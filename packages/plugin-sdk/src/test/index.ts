export type { TestBackgroundPrograms, TestProgramEnd } from "./background-programs.ts";
export type { TestPrograms } from "./programs.ts";
export type { PersonCommand } from "./recording.ts";
export type { LogLevel } from "./runner.ts";
export type {
	FileAnswer,
	HostAction,
	HostRun,
	LogEntry,
	LookOptions,
	ReadFileOptions,
	StartOptions,
	TestHostOptions,
} from "./test-host.ts";

export * as Recording from "./recording.ts";
export { RunnerMissing } from "./runner.ts";
export { NoAnswer, PluginFailed } from "./test-host.ts";
export { programsOfMachine } from "./background-programs.ts";
export * as TestHost from "./test-host.ts";
