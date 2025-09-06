import {
	ApplicationIntegrationType,
	ChannelType,
	InteractionContextType,
	SlashCommandBuilder,
} from "discord.js";
import { Logger } from "../logger";
import { COMMAND_METADATA_KEY, OPTION_METADATA_KEY } from "./decorators";
import type {
	AutocompleteContext,
	CommandContext,
	CommandHandler,
	CommandMetadata,
	OptionMetadata,
} from "./types";
import "reflect-metadata";

type Constructor<T = object> = new (...args: unknown[]) => T;

interface CommandInstance {
	metadata: CommandMetadata;
	handler: CommandHandler;
	builder: SlashCommandBuilder;
}

export class CommandRegistry {
	private commands = new Map<string, CommandInstance>();
	private logger = Logger.create("CommandRegistry");

	register<T extends CommandHandler>(HandlerClass: Constructor<T>): void {
		const handler = new HandlerClass();
		const metadata: CommandMetadata = Reflect.getMetadata(COMMAND_METADATA_KEY, HandlerClass);

		if (!metadata) {
			throw new Error(`Command ${HandlerClass.name} is missing @Command decorator`);
		}

		const builder = new SlashCommandBuilder()
			.setName(metadata.name)
			.setDescription(metadata.description);

		if (metadata.permissions) {
			builder.setDefaultMemberPermissions(
				metadata.permissions.reduce((acc, perm) => acc | perm, 0n),
			);
		}

		if (metadata.guildOnly) {
			builder.setContexts([InteractionContextType.Guild]);
			builder.setIntegrationTypes([ApplicationIntegrationType.GuildInstall]);
		}

		this.addOptionsToBuilder(builder, handler, "execute");

		this.commands.set(metadata.name, {
			metadata,
			handler,
			builder,
		});

		this.logger.debug(`Registered command: ${metadata.name}`);
	}

	private addOptionsToBuilder(
		builder: SlashCommandBuilder,
		handler: CommandHandler,
		methodName: string,
	): void {
		const options: OptionMetadata[] =
			Reflect.getMetadata(OPTION_METADATA_KEY, handler, methodName) || [];

		options.forEach((option: OptionMetadata) => {
			if (!option) return;

			switch (option.type) {
				case "string":
					builder.addStringOption((opt) => {
						opt
							.setName(option.name)
							.setDescription(option.description)
							.setRequired(option.required);

						if (option.autocomplete) {
							opt.setAutocomplete(true);
						}

						if (option.choices) {
							opt.addChoices(
								...option.choices.map((choice) => ({
									name: choice.name,
									value: choice.value as string,
								})),
							);
						}

						return opt;
					});
					break;
				case "channel":
					builder.addChannelOption((opt) =>
						opt
							.setName(option.name)
							.setDescription(option.description)
							.setRequired(option.required)
							.addChannelTypes(ChannelType.GuildText),
					);
					break;
				case "user":
					builder.addUserOption((opt) =>
						opt
							.setName(option.name)
							.setDescription(option.description)
							.setRequired(option.required),
					);
					break;
				case "integer":
					builder.addIntegerOption((opt) => {
						opt
							.setName(option.name)
							.setDescription(option.description)
							.setRequired(option.required);

						if (option.choices) {
							opt.addChoices(
								...option.choices.map((choice) => ({
									name: choice.name,
									value: choice.value as number,
								})),
							);
						}

						return opt;
					});
					break;
				case "boolean":
					builder.addBooleanOption((opt) =>
						opt
							.setName(option.name)
							.setDescription(option.description)
							.setRequired(option.required),
					);
					break;
			}
		});
	}

	getCommands(): SlashCommandBuilder[] {
		return Array.from(this.commands.values()).map((cmd) => cmd.builder);
	}

	async handleCommand(ctx: CommandContext): Promise<void> {
		const command = this.commands.get(ctx.interaction.commandName);

		if (!command) {
			await ctx.interaction.reply({
				content: "Command not found!",
				ephemeral: true,
			});
			return;
		}

		try {
			// Check permissions
			if (command.metadata.guildOnly && !ctx.interaction.guild) {
				await ctx.interaction.reply({
					content: "This command can only be used in a server.",
					ephemeral: true,
				});
				return;
			}

			// Defer the reply to allow more time for command execution
			await ctx.interaction.deferReply();

			await command.handler.execute(ctx);

			this.logger.debug(`Command executed: ${ctx.interaction.commandName}`, {
				user: ctx.interaction.user.tag,
				guild: ctx.interaction.guild?.name,
			});
		} catch (error) {
			this.logger.error(`Error executing command ${ctx.interaction.commandName}:`, error as Error);

			const errorMessage = "An error occurred while executing this command.";

			if (ctx.interaction.replied || ctx.interaction.deferred) {
				await ctx.interaction.followUp({ content: errorMessage, ephemeral: true });
			} else {
				await ctx.interaction.reply({ content: errorMessage, ephemeral: true });
			}
		}
	}

	async handleAutocomplete(ctx: AutocompleteContext): Promise<void> {
		const command = this.commands.get(ctx.interaction.commandName);

		if (!command || !command.handler.autocomplete) {
			return;
		}

		try {
			await command.handler.autocomplete(ctx);
		} catch (error) {
			this.logger.error(
				`Error in autocomplete for ${ctx.interaction.commandName}:`,
				error as Error,
			);
		}
	}
}
