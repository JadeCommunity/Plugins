import type { PromptContent } from "@jade/plugin-sdk/contract";
import type { JsonValue } from "@jade/plugin-sdk/server";

/** The members of the command `prompt`. */
export type Prompt = { readonly message: string; readonly images?: ReadonlyArray<JsonValue> };

/**
 * A prompt as Pi takes it, or nothing when it has neither a text nor an image.
 *
 * Pi has one text and a list of images, and gives the model the images after the text. So the order among the texts and
 * among the images stays, and the place of an image between two texts is lost.
 */
export function promptOf(content: ReadonlyArray<PromptContent>): Prompt | undefined {
	const message = content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");

	const images = content.flatMap((block) => {
		return block.type === "image" ? [{ type: "image", data: block.data, mimeType: block.mediaType }] : [];
	});

	if (images.length > 0) return { message, images };

	return message === "" ? undefined : { message };
}
