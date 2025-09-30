# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is an MCP (Model Context Protocol) server that provides image generation capabilities using Google's Gemini 2.5 Flash Image Preview model. The server exposes a `generate_image` tool that can be used by MCP clients like Claude Code to generate images from text prompts, with optional support for image-to-image generation.

## Architecture

- **Single-file implementation**: The entire server is implemented in `index.js`
- **MCP Server**: Built using `@modelcontextprotocol/sdk` with stdio transport
- **Tool**: `generate_image` - accepts a text prompt and optional base64-encoded input image
- **API Integration**: Communicates with Gemini API at `generativelanguage.googleapis.com`

## Environment Setup

The server requires the `GEMINI_API_KEY` environment variable to be set. This should be a valid Google Gemini API key.

## Running the Server

```bash
npm start
# or
node index.js
```

The server runs on stdio and is designed to be invoked by MCP clients, not run directly by users.

## Key Implementation Details

- The server uses `StdioServerTransport` for communication with MCP clients
- Image generation responses include both a text confirmation and the actual image data
- Error handling returns structured error responses with `isError: true`
- The API endpoint uses the `gemini-2.5-flash-image-preview` model
- Generated images are returned as base64-encoded data with MIME type information