import {
	type AutocompleteInteraction,
	type ChatInputCommandInteraction,
	Role,
	TextChannel,
	User,
} from "discord.js";
import type { GovBot } from "../index";

export interface CommandContext {
	interaction: ChatInputCommandInteraction;
	bot: GovBot;
}

export interface AutocompleteContext {
	interaction: AutocompleteInteraction;
	bot: GovBot;
}

export interface CommandMetadata {
	name: string;
	description: string;
	permissions?: bigint[];
	guildOnly?: boolean;
	category?: string;
}

export interface CommandHandler {
	execute(ctx: CommandContext): Promise<void>;
	autocomplete?(ctx: AutocompleteContext): Promise<void>;
}

export interface OptionMetadata {
	type: "string" | "channel" | "user" | "role" | "integer" | "boolean" | "number";
	name: string;
	description: string;
	required: boolean;
	choices?: Array<{ name: string; value: string | number }>;
	autocomplete?: boolean;
}

export { User, TextChannel, Role };
