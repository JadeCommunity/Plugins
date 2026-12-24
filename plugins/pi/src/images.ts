import type { Model } from "./messages.ts";
import type { ImageSupport } from "@jade/plugin-sdk/contract";

/** The images that Pi takes as they are. It makes them smaller for the model when they are large. */
const imageSupport: ImageSupport = { mediaTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"] };

/** The images that a model takes. Pi leaves an image out for a model that takes only text. */
export function imagesOf({ input = [] }: Model): ImageSupport | undefined {
	return input.includes("image") ? imageSupport : undefined;
}
