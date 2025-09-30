# mcp-gemini-image

An MCP (Model Context Protocol) server that provides image generation capabilities using Google's Gemini 2.5 Flash Image Preview model.

## Features

- **Text-to-Image Generation**: Generate images from text prompts
- **Image-to-Image Generation**: Transform existing images with text guidance
- **Resource Management**: Access generated images through MCP resources
- **Automatic Cleanup**: Auto-deletes images older than 8 hours on startup
- **Security**: Built-in rate limiting, input validation, and file size limits

## Installation

```bash
npm install
```

## Configuration

### Setting up the API Key

You'll need a Google Gemini API key. Get one from [Google AI Studio](https://aistudio.google.com/app/apikey).

Set the environment variable:

```bash
export GEMINI_API_KEY="your-api-key-here"
```

### Adding to Claude Desktop

Add this configuration to your Claude Desktop config file:

**MacOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
**Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "mcp-gemini-image": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-gemini-image/index.js"],
      "env": {
        "GEMINI_API_KEY": "your-api-key-here"
      }
    }
  }
}
```

Or if installed globally via npm:

```json
{
  "mcpServers": {
    "mcp-gemini-image": {
      "command": "mcp-gemini-image",
      "env": {
        "GEMINI_API_KEY": "your-api-key-here"
      }
    }
  }
}
```

## Usage

Once configured, the server provides two tools:

### `generate_image`

Generate an image from a text prompt.

**Parameters:**
- `prompt` (string, required): Text description of the image to generate
- `input_image` (string, optional): Base64-encoded input image for image-to-image generation
- `input_image_mime_type` (string, optional): MIME type of input image (default: "image/png")

**Example:**
```javascript
{
  "prompt": "A serene mountain landscape at sunset",
  "input_image": "base64encodeddata...",
  "input_image_mime_type": "image/jpeg"
}
```

### `cleanup_images`

Delete generated images based on age.

**Parameters:**
- `max_age_hours` (number, optional): Delete only images older than this many hours. If not specified, deletes all images.

**Example:**
```javascript
{
  "max_age_hours": 24
}
```

## Resources

Generated images are exposed as MCP resources with URIs in the format:
```
gemini-image:///<filename>
```

These resources can be read by MCP clients to access the generated images.

## Security Features

- **Rate Limiting**: 10 requests per minute
- **Input Validation**: Validates prompts and base64 data
- **File Size Limits**:
  - Generated images: 10MB max
  - Input images: 20MB max (base64)
  - Prompts: 10,000 characters max
- **Path Traversal Protection**: Validates all file paths
- **Extension Whitelist**: Only allows png, jpeg, jpg, webp, gif
- **Automatic Cleanup**: Removes images older than 8 hours on startup

## Development

Run the server directly:

```bash
npm start
```

The server uses stdio transport and is designed to be invoked by MCP clients.

## File Structure

```
.
├── index.js           # Main server implementation
├── package.json       # NPM configuration
├── .gitignore        # Excludes generated_images/
├── CLAUDE.md         # Claude Code guidance
└── generated_images/ # Auto-generated images (created automatically)
```

## Troubleshooting

### "GEMINI_API_KEY environment variable is required"

Make sure you've set the `GEMINI_API_KEY` environment variable in your MCP client configuration.

### "Rate limit exceeded"

The server limits requests to 10 per minute. Wait a moment before trying again.

### "Invalid or unsupported image type"

Only png, jpeg, jpg, webp, and gif formats are supported.

## License

MIT