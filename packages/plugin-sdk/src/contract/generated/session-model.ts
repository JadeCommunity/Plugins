// Generated from the JSON Schema of the host protocol by `devenv tasks run plugins:generate`. Do not edit it.
//
// These are the types of the session model as a plugin meets them. A value that the plugin receives can be of a kind that
// a later host adds, and a value that it gives cannot (D-0071).

import { Schema } from "effect";

import { openEnumeration, openUnion } from "../open-union.ts";

/** What the files on the disk are compared with. */
export const Comparison = openEnumeration(["mainBranch", "uncommitted"]);

export type Comparison = typeof Comparison.Type;

/** The value of a select option. */
export const SelectValue = Schema.Struct({
	/** One of the values of the option's choices. */
	value: Schema.String,
});

export type SelectValue = typeof SelectValue.Type;

/** The value of a boolean option. */
export const BooleanValue = Schema.Struct({
	value: Schema.Boolean,
});

export type BooleanValue = typeof BooleanValue.Type;

/** A new value for a configuration option. Its type matches the option's control. */
export const ConfigurationOptionValue = openUnion("type", {
	/** A value of a select option. */
	select: SelectValue.fields,
	/** A value of a boolean option. */
	boolean: BooleanValue.fields,
});

export type ConfigurationOptionValue = typeof ConfigurationOptionValue.Type;

/**
 * The agent's own name for a step of a plan, such as the number of a task
 * of Claude Code. Clients may ignore it (D-0098).
 */
export const PlanEntryIdentifier = Schema.String;

export type PlanEntryIdentifier = typeof PlanEntryIdentifier.Type;

/** How much an entry of a plan matters, as the agent sees it. */
export const PlanEntryPriority = openEnumeration(["high", "medium", "low"]);

export type PlanEntryPriority = typeof PlanEntryPriority.Type;

/** How far an entry of a plan got. */
export const PlanEntryStatus = openEnumeration(["pending", "running", "completed"]);

export type PlanEntryStatus = typeof PlanEntryStatus.Type;

/** One step of a plan. */
export const PlanEntry = Schema.Struct({
	/** What the step is, for the person. */
	content: Schema.String,
	/**
	 * The agent's own name for the step, with which a driver applies the
	 * agent's later changes of the step after a restart (D-0098). Nothing when
	 * the agent does not name its steps.
	 */
	identifier: Schema.optionalKey(Schema.NullOr(PlanEntryIdentifier)),
	priority: PlanEntryPriority,
	status: PlanEntryStatus,
});

export type PlanEntry = typeof PlanEntry.Type;

/**
 * The plan of a session, such as an agent's todo list. An update replaces it
 * whole (D-0040).
 */
export const Plan = Schema.Struct({
	/** The steps, in order. Empty when the session has no plan. */
	entries: Schema.Array(PlanEntry),
});

export type Plan = typeof Plan.Type;

/** A piece of text. */
export const TextContent = Schema.Struct({
	/** The text, in Markdown when it comes from an agent. */
	text: Schema.String,
});

export type TextContent = typeof TextContent.Type;

/** The format of an image, as its media type. The host checks the bytes of an image against it, so it takes only the ones that it knows. */
export const ImageMediaType = openEnumeration(["image/png", "image/jpeg", "image/gif", "image/webp"]);

export type ImageMediaType = typeof ImageMediaType.Type;

/** An image that the person adds to a prompt. */
export const PromptImage = Schema.Struct({
	/** The bytes of the image, in base64 with padding (RFC 4648, section 4). */
	data: Schema.String,
	mediaType: ImageMediaType,
});

export type PromptImage = typeof PromptImage.Type;

/** A block of the content of a prompt. File mentions come later as a new variant (T-0168). */
export const PromptContent = openUnion("type", {
	/** Text that the person wrote. */
	text: TextContent.fields,
	/** An image, when the model of the session takes it. */
	image: PromptImage.fields,
});

export type PromptContent = typeof PromptContent.Type;

/** The identifier of one option of a question, unique inside the question. */
export const QuestionOptionIdentifier = Schema.String;

export type QuestionOptionIdentifier = typeof QuestionOptionIdentifier.Type;

/**
 * The options that the person picked, and what they wrote.
 *
 * A question that
 * takes one option has either one option or a text, and a question that takes
 * more has at least one of the two.
 */
export const ChoiceAnswer = Schema.Struct({
	options: Schema.Array(QuestionOptionIdentifier),
	/**
	 * The answer in the person's own words, when they wrote one. Only a
	 * question whose input has `takesText` takes it, and it holds more than
	 * white space.
	 */
	text: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

export type ChoiceAnswer = typeof ChoiceAnswer.Type;

/** The person's yes or no. */
export const ConfirmationAnswer = Schema.Struct({
	confirmed: Schema.Boolean,
});

export type ConfirmationAnswer = typeof ConfirmationAnswer.Type;

/** The text that the person wrote. */
export const TextAnswer = Schema.Struct({
	text: Schema.String,
});

export type TextAnswer = typeof TextAnswer.Type;

/** The person closed the question without answering it. */
export const DismissedAnswer = Schema.Struct({});

export type DismissedAnswer = typeof DismissedAnswer.Type;

/** The person's answer to a question. Its type matches the question's input, or is `dismissed`. */
export const QuestionAnswer = openUnion("type", {
	/** The answer to a choice. */
	choice: ChoiceAnswer.fields,
	/** The answer to a confirmation. */
	confirmation: ConfirmationAnswer.fields,
	/** The answer to a text question. */
	text: TextAnswer.fields,
	/** No answer: the person dismissed the question. */
	dismissed: DismissedAnswer.fields,
});

export type QuestionAnswer = typeof QuestionAnswer.Type;

/** A model that an agent offers, before any session exists (D-0101). */
export type AgentModel = {
	/**
	 * The value, among `efforts`, of the effort that the agent gives a
	 * session of this model when the person picks none: the default that the
	 * person set in the agent, or else the agent's own (T-0088). Nothing when
	 * the agent does not say, or when its default is not one of `efforts`.
	 */
	readonly defaultEffort?: string;
	readonly description?: string;
	/**
	 * How much the model can reason, in the agent's order: the values that the
	 * configuration option of category `thinkingLevel` of a session takes for
	 * this model. Empty when the agent offers no choice.
	 */
	readonly efforts?: ReadonlyArray<ConfigurationOptionChoice>;
	/**
	 * The images that a prompt can carry on this model. Left out when the model
	 * takes none, or when the agent does not say (T-0022).
	 */
	readonly images?: ImageSupport;
	/** The name of the model, for the person. */
	readonly name: string;
	/**
	 * The model as the agent knows it: the value that the configuration
	 * option of category `model` of a session of the agent takes for it.
	 */
	readonly value: string;
};

/**
 * The identifier that an agent gives a session. It is unique only inside
 * that agent, and a fork or a resume can change it (D-0071).
 */
export type AgentSessionIdentifier = string;

/** An option that is on or off. */
export type BooleanControl = {
	readonly currentValue: boolean;
};

/**
 * What the list of the sessions shows of the changes of one, compared with the main
 * branch.
 */
export type ChangeMarks = {
	/** The branch on which the session works, when it is one that the row can name. */
	readonly branch?: string;
	/**
	 * The lines that the session added and removed. What others changed in a folder
	 * that it shares does not count.
	 */
	readonly linesAdded: number;
	readonly linesRemoved: number;
	/** In how many worktrees the session works. Left out for none. */
	readonly worktrees?: number;
};

/** How much of a file a proposed change sets. */
export type ChangeScope =
	/** The change is in one place of the file, and the rest stays. */
	| "onePlace"
	/** The new text takes the place of the old one wherever the file has it. */
	| "everyPlace"
	/** The new text becomes the whole file. It replaces what a file at that path holds, and otherwise makes the file. */
	| "wholeFile";

/** A file that changed, without its content. */
export type ChangedFile = {
	/** Whether the content is no text, so that it has no lines. */
	readonly binary?: boolean;
	readonly change: FileChange;
	readonly linesAdded: number;
	readonly linesRemoved: number;
	/** The path that a renamed file had. */
	readonly oldPath?: string;
	/** The path of the file in its repository. */
	readonly path: string;
};

/** Files that changed, with their numbers. */
export type ChangedFiles = {
	/** How many files changed, with those that the list leaves out. So do the lines. */
	readonly count: number;
	/** The files, up to 1000 of them. */
	readonly files: ReadonlyArray<ChangedFile>;
	readonly linesAdded: number;
	readonly linesRemoved: number;
};

/** A repository, or a worktree of one, in which a session works. */
export type ChangedRepository = {
	/** The branch, or nothing when the folder is on none. */
	readonly branch?: string;
	/** What the files are compared with here, such as `main`. */
	readonly comparedWith: string;
	/**
	 * What the session changed: everything in a folder that it has for itself, and in
	 * one that it shares the files that its agent said it edited.
	 */
	readonly edited: ChangedFiles;
	/**
	 * The absolute path of the folder on the host. It tells the repositories of a
	 * session apart.
	 */
	readonly folder: string;
	/** Whether the folder is a worktree beside the first one of the repository. */
	readonly isWorktree?: boolean;
	/** The name of the repository, for the person. */
	readonly name: string;
	/**
	 * The other changes in a folder that the session shares. Nobody can say who made
	 * them.
	 */
	readonly others?: ChangedFiles;
};

/**
 * A question answered by picking among options, or in the person's own words
 * when the agent takes them (D-0147).
 */
export type ChoiceInput = {
	/** Whether the person can pick more than one option. */
	readonly multiple: boolean;
	readonly options: ReadonlyArray<QuestionOption>;
	/**
	 * Whether the agent takes a text of the person: in place of an option, or
	 * beside the picked ones when the person can pick more than one. Left out
	 * when it is false.
	 */
	readonly takesText?: boolean;
};

/**
 * A setting of a session that the agent lets the person change, such as the
 * model or the mode (D-0040).
 */
export type ConfigurationOption = {
	readonly category: ConfigurationOptionCategory;
	readonly control: ConfigurationOptionControl;
	readonly description?: string;
	readonly identifier: ConfigurationOptionIdentifier;
	/** The name of the option, for the person. */
	readonly name: string;
};

/** What a configuration option is about, so that a client can put the common ones in their usual place. */
export type ConfigurationOptionCategory =
	/** The model that the agent uses. */
	| "model"
	/** The mode of the agent, such as its permission mode. A v1 ACP agent's modes become an option of this category (D-0040). */
	| "mode"
	/** How much the model reasons. */
	| "thinkingLevel"
	/** Anything else. */
	| "other";

/** One value that a select option can take. */
export type ConfigurationOptionChoice = {
	readonly description?: string;
	/**
	 * The images that a prompt can carry while this value holds, as in
	 * `AgentModel` (T-0022). Only a value of an option of category `model` sets
	 * it.
	 */
	readonly images?: ImageSupport;
	/** The name of the value, for the person. */
	readonly name: string;
	/**
	 * Whether the agent does everything without asking the person while this
	 * value holds, as in Claude Code's mode `bypassPermissions` (T-0152). Only
	 * a value of an option of category `mode` sets it, and a value that asks
	 * for some things or refuses them does not. Left out when it is false.
	 */
	readonly unrestricted?: boolean;
	/** The value as the agent knows it. */
	readonly value: string;
};

/** How the person changes a configuration option, with its current value. */
export type ConfigurationOptionControl =
	/** A choice among values. */
	| ({ readonly type: "select" } & SelectControl)
	/** A switch. */
	| ({ readonly type: "boolean" } & BooleanControl);

/** The identifier of a configuration option, unique inside its session. */
export type ConfigurationOptionIdentifier = string;

/**
 * The update of kind `session/configurationOptions`: replaces the list of
 * configuration options of the session whole.
 */
export type ConfigurationOptionsUpdate = {
	readonly configurationOptions: ReadonlyArray<ConfigurationOption>;
};

/** A question answered by yes or no. */
export type ConfirmationInput = {};

/** A block of the content of a message or of a tool call. */
export type ContentBlock =
	/** Text that the person or the agent wrote. */
	| ({ readonly type: "text" } & TextContent)
	/** The reasoning that an agent shows while it works. */
	| ({ readonly type: "thinking" } & ThinkingContent);

/** A part of what the context of a session holds (T-0176). */
export type ContextPart = {
	/**
	 * Whether the tokens are an estimate, because the agent does not count this
	 * part. Left out when it is false.
	 */
	readonly estimated?: boolean;
	readonly kind: ContextPartKind;
	/**
	 * The name of the part, for the person, in the words of the agent. A part
	 * of the kind `other` has one, and so does a part of a kind that a later
	 * version adds, so that a client can show a part whose kind it does not
	 * know.
	 */
	readonly name?: string;
	readonly tokens: number;
};

/** What a part of the context of a session holds (T-0176). */
export type ContextPartKind =
	/** The prompt of the system, without what has a kind of its own. */
	| "systemPrompt"
	/** The tools that the agent has without an MCP server. */
	| "systemTools"
	/** The tools of MCP servers. */
	| "mcpTools"
	/** The files with instructions for the agent, such as `AGENTS.md` and `CLAUDE.md`, with those that the person has for every project. */
	| "projectInstructions"
	/** The list of skills that the agent can load. */
	| "skills"
	/** What the person and the agent wrote, with the thoughts of the agent. */
	| "messages"
	/** The tool calls and what the tools gave. */
	| "toolUses"
	/** Anything else, which the name of the part says. */
	| "other";

/** An amount of money. */
export type Cost = {
	readonly amount: number;
	/** The code of the currency, as in ISO 4217, such as `USD`. */
	readonly currency: string;
};

/** The identifier of a diff, unique inside its session. */
export type DiffIdentifier = string;

/**
 * The update of kind `session/diff`: adds a diff, or replaces the diff with
 * the same identifier whole.
 */
export type DiffUpdate = {
	/** The diff that the update adds or replaces. */
	readonly diff: DiffIdentifier;
	readonly newText: string;
	readonly oldText?: string;
	readonly path: string;
	readonly toolCall?: ToolCallIdentifier;
};

/** How a file changed. */
export type FileChange =
	/** The file is new, also when nobody added it to a commit yet. */
	| "added"
	/** The content or the mode of the file changed. */
	| "modified"
	/** The file is gone. */
	| "deleted"
	/** The file has another path, and maybe another content. */
	| "renamed";

/**
 * The images that a model takes in a prompt, as the plugin of its agent says
 * (D-0080, T-0022).
 */
export type ImageSupport = {
	/** The media types that the model takes. */
	readonly mediaTypes: ReadonlyArray<ImageMediaType>;
};

/**
 * The update of kind `session/messageChunk`: a piece of a message that is
 * still streaming. It adds the message when it does not exist yet.
 *
 * A chunk appends to the message. When the last block of the message has the
 * same type as the chunk, and both are text or thinking, the chunk's text
 * goes at the end of that block, and a thought takes the end time of the chunk.
 * Otherwise the chunk becomes a new block. `ContentBlock::append_to` does it.
 */
export type MessageChunk = {
	readonly content: ContentBlock;
	readonly message: MessageIdentifier;
	readonly role: MessageRole;
};

/** The identifier of a message, unique inside its session. */
export type MessageIdentifier = string;

/** Who wrote a message. */
export type MessageRole =
	/** The person, through a prompt. */
	| "user"
	/** The agent. */
	| "assistant";

/**
 * The update of kind `session/message`: adds a message, or replaces the
 * content of one (D-0040). A message is an upsert by identifier.
 *
 * A message with the identifier of a prompt of the queue is that prompt, whose
 * turn starts, so the update also takes it out of the queue (T-0021).
 * `PromptQueue::apply` does it.
 */
export type MessageUpdate = {
	/**
	 * The whole content of the message. Left out, the content stays as it
	 * was, or is empty for a new message.
	 */
	readonly content?: ReadonlyArray<ContentBlock>;
	/** The message that the update adds or changes. */
	readonly message: MessageIdentifier;
	readonly role: MessageRole;
};

/** Something that the person allows with a permission request. A client that does not know its type tells the person that it cannot show all of the request. */
export type PermissionContent =
	/** A change of a file. */
	| ({ readonly type: "change" } & ProposedChange)
	/** The plan that the agent wants to carry out, in Markdown. */
	| ({ readonly type: "plan" } & ProposedText)
	/** The arguments of the tool call, as JSON that a person can read. Only those that the rest of the request does not show, when it shows some. */
	| ({ readonly type: "arguments" } & ProposedText);

/** One answer that a permission request offers. */
export type PermissionOption = {
	/**
	 * How many characters are missing at the end of the name, because it is
	 * longer than what an option carries. The name then ends with an ellipsis.
	 * Left out when it is whole.
	 */
	readonly charactersLeftOut?: number;
	readonly identifier: PermissionOptionIdentifier;
	readonly kind: PermissionOptionKind;
	/** The label of the option, for the person. */
	readonly name: string;
};

/**
 * The identifier of one option of a permission request, unique inside the
 * request.
 */
export type PermissionOptionIdentifier = string;

/** What choosing an option of a permission request does. */
export type PermissionOptionKind =
	/** Allows this once. */
	| "allowOnce"
	/** Allows this and the same action from now on. */
	| "allowAlways"
	/** Refuses this once. */
	| "rejectOnce"
	/** Refuses this and the same action from now on. */
	| "rejectAlways";

/**
 * An agent's request for the person's permission, such as to run a command
 * (D-0028). A plugin never answers one itself (D-0034).
 */
export type PermissionRequest = {
	/**
	 * How many characters are missing at the end of the title and of the detail
	 * together, because they are longer than what a request carries. A text that
	 * misses some ends with an ellipsis. Left out when both are whole.
	 */
	readonly charactersLeftOut?: number;
	/**
	 * What the person allows, as far as the title does not say it (T-0186).
	 *
	 * The host shortens long texts, and each content says how much of it is
	 * missing. Only a request that waits has content: what happened after the
	 * answer is in the transcript, and a change that the person refused is
	 * nowhere.
	 */
	readonly content?: ReadonlyArray<PermissionContent>;
	/**
	 * What the agent says about the request, such as what a command does, as
	 * plain text. It is the word of the agent, and nothing checked it.
	 */
	readonly detail?: string;
	readonly identifier: PermissionRequestIdentifier;
	/** The answers on offer, in the agent's order. */
	readonly options: ReadonlyArray<PermissionOption>;
	/** What the agent asks for, for the person. */
	readonly title: string;
	/** The tool call that needs the permission, when there is one. */
	readonly toolCall?: ToolCallIdentifier;
};

/** The identifier of a permission request, unique inside its session. */
export type PermissionRequestIdentifier = string;

/** The update of kind `session/plan`: replaces the plan of the session whole. */
export type PlanUpdate = {
	readonly entries: ReadonlyArray<PlanEntry>;
};

/**
 * The repositories in which a session of a project can work: what a plugin answers, and
 * the result of `project/list_repositories`.
 */
export type ProjectRepositories = {
	/** The repository that has the folder of the project, or else those right inside of it. */
	readonly repositories: ReadonlyArray<ProjectRepository>;
};

/** A repository in which a session of a project can work. */
export type ProjectRepository = {
	/** The branch of the first folder, from which a new one starts. Left out, it has none. */
	readonly branch?: string;
	/** The first folder of the repository, which a [`NewWorktree`] names. */
	readonly folder: string;
	/**
	 * Whether the repository has the folder of the project. The agent of a session then
	 * runs inside of its worktree.
	 */
	readonly hasProject?: boolean;
	/** The worktrees that are there, without the first folder. */
	readonly worktrees?: ReadonlyArray<RepositoryWorktree>;
};

/**
 * A change of a file that an agent wants to make. Nothing changed yet, and
 * nothing does when the person refuses, so it is no `Diff` of the transcript.
 */
export type ProposedChange = {
	/**
	 * How many characters are missing at the end of the two texts together,
	 * because the change is longer than what a request carries. Left out when
	 * the texts are whole.
	 */
	readonly charactersLeftOut?: number;
	/** The text that the file has there after the change. */
	readonly newText: string;
	/**
	 * The text that the new one takes the place of. It is empty for a change
	 * that only adds. Left out when the agent does not say what the file holds
	 * there, so a client must not show the change as one that removes nothing.
	 */
	readonly oldText?: string;
	/** The path of the file. */
	readonly path: string;
	/** Where in the file the new text goes. */
	readonly scope: ChangeScope;
};

/** A text that an agent wants the person to approve. */
export type ProposedText = {
	/**
	 * How many characters are missing at the end of the text, because it is
	 * longer than what a request carries. Left out when the text is whole.
	 */
	readonly charactersLeftOut?: number;
	readonly text: string;
};

/**
 * A question that an agent asks the person, such as a choice between options
 * (D-0080). A plugin never answers one itself.
 */
export type Question = {
	/**
	 * How many characters are missing at the end of the title and of the detail
	 * together, because they are longer than what a question carries. A text that
	 * misses some ends with an ellipsis. Left out when both are whole.
	 */
	readonly charactersLeftOut?: number;
	/** More about the question, when the agent gives it. */
	readonly detail?: string;
	readonly identifier: QuestionIdentifier;
	readonly input: QuestionInput;
	/** The question, for the person. */
	readonly title: string;
};

/**
 * The identifier of a question that an agent asks the person, unique
 * inside its session (D-0080).
 */
export type QuestionIdentifier = string;

/** How the person answers a question. */
export type QuestionInput =
	/** By picking among options. */
	| ({ readonly type: "choice" } & ChoiceInput)
	/** By yes or no. */
	| ({ readonly type: "confirmation" } & ConfirmationInput)
	/** With text. */
	| ({ readonly type: "text" } & TextInput);

/** One option of a question. */
export type QuestionOption = {
	/**
	 * How many characters are missing at the end of the label and of the
	 * description together, because they are longer than what an option carries.
	 * A text that misses some ends with an ellipsis. Left out when both are
	 * whole.
	 */
	readonly charactersLeftOut?: number;
	readonly description?: string;
	readonly identifier: QuestionOptionIdentifier;
	/** The label of the option, for the person. */
	readonly label: string;
};

/** A worktree that a session can take. */
export type RepositoryWorktree = {
	/** The branch of the worktree. Left out, it has none. */
	readonly branch?: string;
	/** The absolute path of the worktree, which an [`ExistingWorktree`] names. */
	readonly folder: string;
};

/** An option that takes one of a list of values. */
export type SelectControl = {
	readonly choices: ReadonlyArray<ConfigurationOptionChoice>;
	/** The value of the current choice. */
	readonly currentValue: string;
};

/**
 * The update of kind `session/details`: some fields of the session changed.
 * A field left out stays as it was.
 */
export type SessionDetailsUpdate = {
	readonly agentSession?: AgentSessionIdentifier;
	readonly linesAdded?: number;
	readonly linesRemoved?: number;
	readonly title?: string;
	readonly updatedAt?: Timestamp;
};

/**
 * Jade's identifier of a session. The host makes it when the session
 * enters the index, and it never changes (D-0071). The agent's own
 * identifier is an [`AgentSessionIdentifier`], kept beside it.
 */
export type SessionIdentifier = string;

/**
 * A slash command that an agent announces, which the person runs by sending
 * a prompt that starts with its name (D-0040).
 */
export type SlashCommand = {
	readonly description: string;
	/** A hint for the text that follows the name, when the command takes any. */
	readonly inputHint?: string;
	/** The name, without the slash. */
	readonly name: string;
};

/**
 * The update of kind `session/slashCommands`: replaces the list of slash
 * commands of the session whole.
 */
export type SlashCommandsUpdate = {
	readonly slashCommands: ReadonlyArray<SlashCommand>;
};

/** Why a turn ended. */
export type StopReason =
	/** The agent finished the turn. */
	| "turnEnded"
	/** The turn reached a limit of the agent, such as its maximum of tokens or of requests in a turn. */
	| "limitReached"
	/** The agent refused to go on. */
	| "refused"
	/** The person cancelled the turn. */
	| "cancelled"
	/** The host set it: the agent's process ended during the turn (T-0010). */
	| "agentExited"
	/** The host set it: the host stopped during the turn, and the session was interrupted (D-0042). */
	| "hostStopped";

/** A question answered with text. */
export type TextInput = {
	/** The text that the field starts with. */
	readonly initialText?: string;
	/** Whether the answer can span several lines, as in an editor. */
	readonly multiline: boolean;
	/** A hint shown in the empty field. */
	readonly placeholder?: string;
};

/**
 * The reasoning that an agent shows while it works, with the time that it took
 * (T-0181).
 *
 * The host keeps the times, so a session that is opened again still has them. A
 * thought that came whole, or from a host of before, has none.
 */
export type ThinkingContent = {
	/**
	 * When the last piece of the thought came. While the agent thinks, it grows
	 * with each piece.
	 */
	readonly endedAt?: Timestamp;
	/**
	 * When the agent started to think. A driver gives it with the first piece
	 * when its agent says so, because a provider can hold the text back until
	 * much of the thought is done. The host takes the time of the first piece
	 * otherwise.
	 */
	readonly startedAt?: Timestamp;
	/** The text of the thought, in Markdown. */
	readonly text: string;
};

/**
 * A moment in time, as the number of milliseconds since the Unix epoch, in
 * UTC.
 */
export type Timestamp = number;

/** What a tool call does, so that a client can pick an icon for it. ACP calls it the kind of a tool call, and the member `kind` already names the kind of an update. */
export type ToolCallCategory =
	/** Reads files or data. */
	| "read"
	/** Changes files. */
	| "edit"
	/** Removes files. */
	| "delete"
	/** Moves or renames files. */
	| "move"
	/** Searches files or the web. */
	| "search"
	/** Runs a command. */
	| "execute"
	/** Reasons inside the agent. */
	| "think"
	/** Fetches something from the network. */
	| "fetch"
	/** Only runs other tools, as a script that calls them. Each of them is a tool call of its own, whose `parent` is this one (T-0181). */
	| "runTools"
	/** Anything else. */
	| "other";

/**
 * The command that a tool call runs, as the agent gave it to the shell, and what
 * the agent says about it (T-0201).
 */
export type ToolCallCommand = {
	/**
	 * How many characters are missing at the end of `text`, because the command
	 * is longer than what a tool call carries. Left out when it is whole.
	 */
	readonly charactersLeftOut?: number;
	/**
	 * What the agent says that the command does, as plain text. Nothing checked
	 * it. Left out when the agent says nothing.
	 */
	readonly description?: string;
	/** Every line of the command. */
	readonly text: string;
};

/** The identifier of a tool call, unique inside its session. */
export type ToolCallIdentifier = string;

/** How far a tool call got. */
export type ToolCallStatus =
	/** The tool call waits to run, or waits for a permission. */
	| "pending"
	/** The tool call runs. */
	| "running"
	/** The tool call finished. */
	| "completed"
	/** The tool call failed. */
	| "failed"
	/** The tool call was cancelled, or the person refused it. */
	| "cancelled";

/**
 * The update of kind `session/toolCall`: adds a tool call, or changes one
 * (D-0040). The first update of an identifier adds the tool call.
 *
 * A field left out stays as it was. On a new tool call it takes its default:
 * no parent, an empty title, no command, the category `other`, the status
 * `pending`, and no content or locations. A field given replaces the old value.
 */
export type ToolCallUpdate = {
	readonly category?: ToolCallCategory;
	/** The command that the tool call runs. The host shortens a long one. */
	readonly command?: ToolCallCommand;
	readonly content?: ReadonlyArray<ContentBlock>;
	readonly locations?: ReadonlyArray<string>;
	/** The tool call that this one runs in, as in `ToolCall`. */
	readonly parent?: ToolCallIdentifier;
	/** The session that the tool call started, as in `ToolCall`. */
	readonly startedSession?: SessionIdentifier;
	readonly status?: ToolCallStatus;
	/**
	 * What the tool call does. The host shortens a long one, which then ends with
	 * an ellipsis.
	 */
	readonly title?: string;
	/** The tool call that the update adds or changes. */
	readonly toolCall: ToolCallIdentifier;
};

/**
 * What a session used, as far as the agent reports it (D-0040). Each field is
 * left out when the agent does not report it.
 */
export type Usage = {
	/** The tokens that the context of the model holds at most. */
	readonly contextWindow?: number;
	/** What the session cost so far. */
	readonly cost?: Cost;
	/**
	 * What the tokens of `used_tokens` are, in the order of the driver. Their
	 * tokens add up to it, and each kind besides `other` comes at most once.
	 * Empty when the agent does not say it, or not yet (T-0176).
	 */
	readonly parts?: ReadonlyArray<ContextPart>;
	/** The tokens that the context of the session holds. */
	readonly usedTokens?: number;
};

/**
 * The update of kind `session/usage`: replaces the usage of the session
 * whole.
 */
export type UsageUpdate = {
	readonly usage: Usage;
};

/** What a plugin answers about a worktree that Jade is about to take away. */
export type WorktreeCheck = {
	/** Why it has to stay. Without a reason, nothing would be lost with it. */
	readonly holds: ReadonlyArray<WorktreeHold>;
};

/** A reason to keep a worktree. */
export type WorktreeHold = {
	/** How many files, commits or folders there are. Left out, nobody counted. */
	readonly count?: number;
	readonly kind: WorktreeHoldKind;
	/** The first of the files or folders, inside of the worktree. */
	readonly paths?: ReadonlyArray<string>;
	/**
	 * What kept the plugin from finding it out, for the person. Without it the reason is
	 * certain.
	 */
	readonly problem?: string;
};

/** Why Jade does not take a worktree away. */
export type WorktreeHoldKind =
	/** It has files that are not committed. */
	| "files"
	/** It has ignored files that nothing makes again, as far as the plugin knows. */
	| "ignoredFiles"
	/** It has commits that are not known to be on the main branch or in a merged pull request. */
	| "commits"
	/** Another repository or worktree is inside of it. */
	| "nested";

/** What a driver publishes about its session. The member `kind` says what the update is, and the SDK adds the session. */
export type SessionUpdate =
	/** Fields of the session changed. */
	| ({ readonly kind: "session/details" } & SessionDetailsUpdate)
	/** A message was added, or its content replaced. */
	| ({ readonly kind: "session/message" } & MessageUpdate)
	/** A piece of a streaming message, which appends to it. */
	| ({ readonly kind: "session/messageChunk" } & MessageChunk)
	/** A tool call was added or changed. */
	| ({ readonly kind: "session/toolCall" } & ToolCallUpdate)
	/** A diff was added or replaced. */
	| ({ readonly kind: "session/diff" } & DiffUpdate)
	/** The plan was replaced. */
	| ({ readonly kind: "session/plan" } & PlanUpdate)
	/** The configuration options were replaced. */
	| ({ readonly kind: "session/configurationOptions" } & ConfigurationOptionsUpdate)
	/** The slash commands were replaced. */
	| ({ readonly kind: "session/slashCommands" } & SlashCommandsUpdate)
	/** The usage was replaced. */
	| ({ readonly kind: "session/usage" } & UsageUpdate);
