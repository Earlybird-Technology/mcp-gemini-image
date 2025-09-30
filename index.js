#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { writeFile, readFile, mkdir, readdir, unlink, stat } from "fs/promises";
import { existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const API_KEY = process.env.GEMINI_API_KEY;
const API_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent";

const IMAGES_DIR = join(__dirname, "generated_images");
const generatedImages = new Map(); // Store metadata: URI -> { path, mimeType, prompt, timestamp }
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

const server = new Server(
  {
    name: "gemini-image-generator",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
      resources: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "generate_image",
        description: "Generate an image using Gemini's image generation model",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "Text description of the image to generate",
            },
            input_image: {
              type: "string",
              description: "Optional base64 encoded input image for image-to-image generation",
            },
            input_image_mime_type: {
              type: "string",
              description: "MIME type of the input image (e.g., 'image/png', 'image/jpeg')",
              default: "image/png",
            },
          },
          required: ["prompt"],
        },
      },
      {
        name: "cleanup_images",
        description: "Delete generated images. Can delete all images or only images older than a specified age.",
        inputSchema: {
          type: "object",
          properties: {
            max_age_hours: {
              type: "number",
              description: "Optional: Delete only images older than this many hours. If not specified, deletes all images.",
            },
          },
        },
      },
    ],
  };
});

server.setRequestHandler(ListResourcesRequestSchema, async () => {
  return {
    resources: Array.from(generatedImages.entries()).map(([uri, metadata]) => ({
      uri,
      mimeType: metadata.mimeType,
      name: uri.split('///')[1],
      description: `Generated image from prompt: "${metadata.prompt}" (${new Date(metadata.timestamp).toLocaleString()})`,
    })),
  };
});

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const uri = request.params.uri;
  const metadata = generatedImages.get(uri);

  if (!metadata) {
    throw new Error(`Resource not found: ${uri}`);
  }

  const imageBuffer = await readFile(metadata.path);
  const base64Data = imageBuffer.toString('base64');

  return {
    contents: [
      {
        uri,
        mimeType: metadata.mimeType,
        blob: base64Data,
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name === "generate_image") {
    const { prompt, input_image, input_image_mime_type = "image/png" } = request.params.arguments;

    if (!API_KEY) {
      throw new Error("GEMINI_API_KEY environment variable is required");
    }

    const parts = [{ text: prompt }];

    if (input_image) {
      parts.push({
        inline_data: {
          mime_type: input_image_mime_type,
          data: input_image,
        },
      });
    }

    const requestBody = {
      contents: [{
        role: "user",
        parts
      }],
      generationConfig: {
        responseModalities: ["IMAGE"],
      },
    };

    try {
      const response = await fetch(`${API_ENDPOINT}?key=${API_KEY}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Gemini API error: ${response.status} - ${errorText}`);
      }

      // Parse JSON response
      const data = await response.json();

      // Debug logging
      console.error("API Response:", JSON.stringify(data, null, 2));

      if (!data.candidates || data.candidates.length === 0) {
        throw new Error("No image generated");
      }

      const candidate = data.candidates[0];
      const imagePart = candidate.content.parts.find(
        (part) => part.inlineData
      );

      if (!imagePart) {
        throw new Error(`No image data in response. Response: ${JSON.stringify(data)}`);
      }

      // Save image to disk
      if (!existsSync(IMAGES_DIR)) {
        await mkdir(IMAGES_DIR, { recursive: true });
      }

      const timestamp = Date.now();
      const extension = imagePart.inlineData.mimeType.split('/')[1];
      const filename = `image_${timestamp}.${extension}`;
      const filepath = join(IMAGES_DIR, filename);
      const imageUri = `gemini-image:///${filename}`;

      // Write the base64 data to file as binary
      const imageBuffer = Buffer.from(imagePart.inlineData.data, 'base64');
      await writeFile(filepath, imageBuffer);

      // Store metadata
      generatedImages.set(imageUri, {
        path: filepath,
        mimeType: imagePart.inlineData.mimeType,
        prompt,
        timestamp,
      });

      return {
        content: [
          {
            type: "text",
            text: `Image generated successfully and saved to ${filepath}\n\nYou can reference it using: ${imageUri}`,
          },
          {
            type: "resource",
            resource: {
              uri: imageUri,
              mimeType: imagePart.inlineData.mimeType,
              text: `Generated image from prompt: "${prompt}"`,
            },
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error generating image: ${error.message}`,
          },
        ],
        isError: true,
      };
    }
  }

  if (request.params.name === "cleanup_images") {
    const { max_age_hours } = request.params.arguments || {};

    try {
      if (!existsSync(IMAGES_DIR)) {
        return {
          content: [
            {
              type: "text",
              text: "No images directory found. Nothing to clean up.",
            },
          ],
        };
      }

      const files = await readdir(IMAGES_DIR);
      let deletedCount = 0;
      let skippedCount = 0;
      const now = Date.now();
      const maxAgeMs = max_age_hours ? max_age_hours * 60 * 60 * 1000 : null;

      for (const file of files) {
        const filepath = join(IMAGES_DIR, file);
        const fileStat = await stat(filepath);

        if (fileStat.isFile()) {
          const fileAge = now - fileStat.mtimeMs;

          if (maxAgeMs === null || fileAge > maxAgeMs) {
            await unlink(filepath);
            deletedCount++;

            // Remove from metadata map
            const uri = `gemini-image:///${file}`;
            generatedImages.delete(uri);
          } else {
            skippedCount++;
          }
        }
      }

      let message = `Cleanup complete: ${deletedCount} image(s) deleted`;
      if (max_age_hours !== undefined) {
        message += ` (older than ${max_age_hours} hours), ${skippedCount} kept`;
      }

      return {
        content: [
          {
            type: "text",
            text: message,
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error cleaning up images: ${error.message}`,
          },
        ],
        isError: true,
      };
    }
  }

  throw new Error(`Unknown tool: ${request.params.name}`);
});

async function cleanupOldImages() {
  try {
    if (!existsSync(IMAGES_DIR)) {
      return;
    }

    const files = await readdir(IMAGES_DIR);
    const now = Date.now();
    let deletedCount = 0;

    for (const file of files) {
      const filepath = join(IMAGES_DIR, file);
      const fileStat = await stat(filepath);

      if (fileStat.isFile()) {
        const fileAge = now - fileStat.mtimeMs;

        if (fileAge > EIGHT_HOURS_MS) {
          await unlink(filepath);
          deletedCount++;
          console.error(`Deleted old image: ${file}`);
        }
      }
    }

    if (deletedCount > 0) {
      console.error(`Startup cleanup: Deleted ${deletedCount} image(s) older than 8 hours`);
    }
  } catch (error) {
    console.error("Error during startup cleanup:", error);
  }
}

async function main() {
  await cleanupOldImages();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Gemini Image Generator MCP Server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});