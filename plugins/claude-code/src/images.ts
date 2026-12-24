import type { ImageSupport } from "@jade/plugin-sdk/contract";

/**
 * The images that every model of Claude Code takes.
 *
 * Claude Code says nothing about images when it lists its models, so this is what the documentation of Claude says of all
 * of them (https://platform.claude.com/docs/en/build-with-claude/vision). A model of another provider can take none. Claude
 * Code then answers without the images. It makes large ones smaller before it sends them.
 */
export const imageSupport: ImageSupport = { mediaTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"] };
