import "reflect-metadata";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	type ApplicationCommand,
	type ButtonInteraction,
	Client,
	GatewayIntentBits,
	Partials,
	type SlashCommandBuilder,
} from "discord.js";
import { PingCommand } from "./commands/information/ping";
import { CommandRegistry } from "./commands/registry";
import type { AutocompleteContext, CommandContext } from "./commands/types";
import { PingButtonHandler } from "./components/buttons/PingButtons";
import { type BotConfig, ConfigManager } from "./config";
import { Logger } from "./logger";
import { CacheService } from "./services/CacheService";

export interface CacheValue {
	data: unknown;
	timestamp: number;
	ttl?: number;
}

export interface NewsFeed {
	id: string;
	url: string;
	name: string;
	lastFetched?: Date;
	articles?: NewsArticle[];
}

export interface NewsArticle {
	id: string;
	title: string;
	url: string;
	publishedAt: Date;
	summary?: string;
}

export interface Database {
	connect(): Promise<void>;
	disconnect(): Promise<void>;
	query(sql: string, params?: unknown[]): Promise<unknown>;
}

interface CommandChecksumEntry {
	checksum: string;
	lastModified: string;
	description: string;
	optionCount: number;
}

interface CommandChecksumStore {
	version: string;
	lastUpdated: string;
	environment: string;
	commands: Record<string, CommandChecksumEntry>;
}

interface CommandOptionData {
	type: number;
	name: string;
	description: string;
	required?: boolean;
}

export class GovBot {
	client: Client;
	cache: CacheService;
	database: Database | null;
	logger: Logger;
	config: BotConfig | null = null;
	feeds: NewsFeed[] = [];
	commandRegistry: CommandRegistry;
	pingButtonHandler: PingButtonHandler;
	private checksumFile: string;

	constructor() {
		this.logger = Logger.create("GovBot");
		this.checksumFile = join(process.cwd(), ".command-checksums.json");

		this.client = new Client({
			intents: [
				GatewayIntentBits.Guilds,
				GatewayIntentBits.GuildMessages,
				GatewayIntentBits.MessageContent,
			],
			partials: [
				Partials.Message,
				Partials.Channel,
				Partials.Reaction,
				Partials.User,
				Partials.GuildMember,
			],
			allowedMentions: {
				parse: ["users", "roles"],
				repliedUser: false,
			},
		});

		this.cache = new CacheService(5000, 30000); // 5000 entries max, cleanup every 30s
		this.database = null;
		this.commandRegistry = new CommandRegistry();
		this.pingButtonHandler = new PingButtonHandler(this);
		this.feeds = [];

		this.setupEventHandlers();
		this.registerCommands();
	}

	private setupEventHandlers(): void {
		this.client.on("clientReady", async () => {
			this.logger.success(`Bot logged in as ${this.client.user?.tag}`);
			await this.registerSlashCommands();
		});

		this.client.on("interactionCreate", async (interaction) => {
			try {
				if (!interaction.isRepliable()) {
					this.logger.warn("Received non-repliable interaction");
					return;
				}

				if (interaction.isChatInputCommand()) {
					const context: CommandContext = {
						interaction,
						bot: this,
					};
					await this.commandRegistry.handleCommand(context);
				} else if (interaction.isAutocomplete()) {
					const context: AutocompleteContext = {
						interaction,
						bot: this,
					};
					await this.commandRegistry.handleAutocomplete(context);
				} else if (interaction.isButton()) {
					await this.handleButtonInteraction(interaction);
				}
			} catch (error) {
				this.logger.error("Error handling interaction:", error as Error);

				try {
					if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
						await interaction.reply({
							content: "Something went wrong while processing your interaction.",
							ephemeral: true,
						});
					}
				} catch (replyError) {
					this.logger.error("Failed to send error response:", replyError as Error);
				}
			}
		});

		this.client.on("error", (error) => {
			this.logger.error("Discord client error:", error);
		});

		this.client.on("warn", (warning) => {
			this.logger.warn(`Discord client warning: ${warning}`);
		});

		this.client.on("shardError", (error) => {
			this.logger.error("WebSocket connection error:", error);
		});
	}

	private async handleButtonInteraction(interaction: ButtonInteraction): Promise<void> {
		// In production don't handle ping buttons
		if (process.env.NODE_ENV === "production" && interaction.customId.startsWith("ping:")) {
			await interaction.reply({
				content: "This feature is only available in development mode.",
				ephemeral: true,
			});
			return;
		}

		if (interaction.customId.startsWith("ping:")) {
			const action = interaction.customId.split(":")[1];

			switch (action) {
				case "refresh":
					await this.pingButtonHandler.handleRefresh(interaction);
					break;
				case "details":
					await this.pingButtonHandler.handleDetails(interaction);
					break;
				case "cache-stats":
					await this.pingButtonHandler.handleCacheStats(interaction);
					break;
				default:
					this.logger.warn(`Unknown ping button action: ${action}`);
					break;
			}
		} else if (interaction.customId.startsWith("cache:")) {
			if (process.env.NODE_ENV === "production") {
				await interaction.reply({
					content: "This feature is only available in development mode.",
					ephemeral: true,
				});
				return;
			}

			const action = interaction.customId.split(":")[1];

			switch (action) {
				case "clear-expired":
					await this.handleClearExpired(interaction);
					break;
				case "clear-all":
					await this.handleClearAll(interaction);
					break;
				default:
					this.logger.warn(`Unknown cache button action: ${action}`);
					break;
			}
		}
	}

	private async handleClearExpired(interaction: ButtonInteraction): Promise<void> {
		try {
			await interaction.deferReply({ ephemeral: true });

			const statsBefore = this.cache.getStats();
			const cleaned = this.cache.clearExpired();
			const statsAfter = this.cache.getStats();

			await interaction.editReply({
				content:
					`🧹 **Cache Cleanup Complete**\n\n` +
					`• Expired entries removed: **${cleaned}**\n` +
					`• Cache size: **${statsBefore.size}** → **${statsAfter.size}**\n` +
					`• Memory freed: **${cleaned > 0 ? "Yes" : "None needed"}**`,
			});

			this.logger.debug(`Manual cache cleanup: removed ${cleaned} expired entries`);
		} catch (error) {
			this.logger.error("Error clearing expired cache:", error as Error);

			if (interaction.deferred) {
				await interaction.editReply({
					content: "❌ Failed to clear expired cache entries.",
				});
			} else {
				await interaction.reply({
					content: "❌ Failed to clear expired cache entries.",
					ephemeral: true,
				});
			}
		}
	}

	private async handleClearAll(interaction: ButtonInteraction): Promise<void> {
		try {
			await interaction.deferReply({ ephemeral: true });

			const statsBefore = this.cache.getStats();
			this.cache.clear();
			const statsAfter = this.cache.getStats();

			await interaction.editReply({
				content:
					`🗑️ **All Cache Cleared**\n\n` +
					`• Total entries removed: **${statsBefore.size}**\n` +
					`• Cache size: **${statsBefore.size}** → **${statsAfter.size}**\n` +
					`• All namespaces cleared: **${statsBefore.namespaces.join(", ") || "None"}**\n\n` +
					`⚠️ *All cached data has been permanently removed.*`,
			});

			this.logger.debug(`Manual cache clear: removed all ${statsBefore.size} entries`);
		} catch (error) {
			this.logger.error("Error clearing all cache:", error as Error);

			if (interaction.deferred) {
				await interaction.editReply({
					content: "❌ Failed to clear cache.",
				});
			} else {
				await interaction.reply({
					content: "❌ Failed to clear cache.",
					ephemeral: true,
				});
			}
		}
	}

	private registerCommands(): void {
		this.commandRegistry.register(PingCommand);

		// Add more commands eventually

		this.logger.debug("Commands registered with registry");
	}

	private calculateCommandChecksum(command: SlashCommandBuilder): string {
		const commandData = {
			name: command.name,
			description: command.description,
			options:
				command.options?.map((option) => {
					const optionData = option as unknown as CommandOptionData;
					return {
						type: optionData.type,
						name: optionData.name,
						description: optionData.description,
						required: optionData.required,
					};
				}) || [],
			defaultMemberPermissions: command.default_member_permissions,
		};

		// Sort options
		commandData.options.sort((a, b) => a.name.localeCompare(b.name));

		const hash = createHash("sha256");
		hash.update(JSON.stringify(commandData));
		return hash.digest("hex").substring(0, 16);
	}

	private loadCommandChecksums(): CommandChecksumStore {
		try {
			if (existsSync(this.checksumFile)) {
				const data = readFileSync(this.checksumFile, "utf-8");
				const parsed = JSON.parse(data) as CommandChecksumStore;

				// Validate structure and migrate if needed
				if (parsed.version && parsed.commands && typeof parsed.commands === "object") {
					return parsed;
				}
			}
		} catch (_error) {
			this.logger.debug("Failed to load command checksums, starting fresh");
		}

		// Return default structure
		return {
			version: process.env.npm_package_version || "1.0.0",
			lastUpdated: new Date().toISOString(),
			environment: process.env.NODE_ENV || "development",
			commands: {},
		};
	}

	private saveCommandChecksums(store: CommandChecksumStore): void {
		try {
			// Update metadata before saving
			store.lastUpdated = new Date().toISOString();
			store.environment = process.env.NODE_ENV || "development";

			writeFileSync(this.checksumFile, JSON.stringify(store, null, 2));
			this.logger.debug(`Saved checksums for ${Object.keys(store.commands).length} commands`);
		} catch (error) {
			this.logger.warn(`Failed to save command checksums: ${(error as Error).message}`);
		}
	}

	private async needsCommandUpdate(
		existingCommands: ApplicationCommand[],
		newCommands: SlashCommandBuilder[],
	): Promise<boolean> {
		// First check basic counts
		if (existingCommands.length !== newCommands.length) {
			this.logger.debug("Command count mismatch, update needed");
			return true;
		}

		// Load stored checksums
		const checksumStore = this.loadCommandChecksums();
		const newCommandData: Record<string, CommandChecksumEntry> = {};
		let hasChanges = false;

		// Calculate checksums for all new commands
		for (const command of newCommands) {
			const checksum = this.calculateCommandChecksum(command);
			const now = new Date().toISOString();

			newCommandData[command.name] = {
				checksum,
				lastModified: now,
				description: command.description,
				optionCount: command.options?.length || 0,
			};

			// Check if command is new or changed
			const existing = checksumStore.commands[command.name];
			if (!existing || existing.checksum !== checksum) {
				this.logger.debug(`Command ${command.name} has changed (${checksum})`);
				hasChanges = true;
			}
		}

		// Check for removed commands
		for (const storedName of Object.keys(checksumStore.commands)) {
			if (!newCommandData[storedName]) {
				this.logger.debug(`Command ${storedName} was removed`);
				hasChanges = true;
			}
		}

		// Save new checksums if there were changes
		if (hasChanges) {
			checksumStore.commands = newCommandData;
			this.saveCommandChecksums(checksumStore);
		}

		return hasChanges;
	}

	private async smartRegisterCommands(): Promise<void> {
		try {
			this.logger.loading("Checking if command registration is needed...");

			const newCommands = this.commandRegistry.getCommands();
			const existingCommands = await this.client.application?.commands.fetch();

			if (
				!existingCommands ||
				(await this.needsCommandUpdate(Array.from(existingCommands.values()), newCommands))
			) {
				this.logger.loading("Commands need updating, registering...");
				await this.client.application?.commands.set(newCommands);
				this.logger.success(`Successfully updated ${newCommands.length} slash commands`);
			} else {
				this.logger.success("Commands are up to date, skipping registration");
			}
		} catch (error) {
			this.logger.error("Failed to register slash commands:", error as Error);
			throw error;
		}
	}

	private async registerSlashCommands(): Promise<void> {
		try {
			const commands = this.commandRegistry.getCommands();

			if (process.env.NODE_ENV === "development") {
				const guildId = process.env.GUILD_ID;

				if (guildId) {
					this.logger.loading(`Registering ${commands.length} guild commands for development...`);
					const guild = await this.client.guilds.fetch(guildId);
					await guild.commands.set(commands);
					this.logger.success(`Guild commands registered for ${guild.name}`);
				} else {
					this.logger.warn("GUILD_ID not set, falling back to global commands");
					await this.smartRegisterCommands();
				}
			} else {
				await this.smartRegisterCommands();
			}
		} catch (error) {
			this.logger.error("Failed to register slash commands:", error as Error);
			throw error;
		}
	}

	async start(): Promise<void> {
		this.logger.loading("Starting bot...");

		try {
			if (!this.config) {
				this.logger.loading("Loading configuration...");
				this.config = await ConfigManager.getInstance().loadConfig();
				this.logger.success("Configuration loaded.");
			}

			const hasToken = !!this.config.discordToken;
			this.logger.info(`Discord token loaded: ${hasToken ? "✓" : "✗"}`);

			await this.client.login(this.config.discordToken);
			this.logger.success(`Bot started successfully!`);

			return Promise.resolve();
		} catch (error) {
			if (process.env.NODE_ENV === "development") throw error;
			this.logger.failure("Encountered an error while starting the bot", error as Error);

			return Promise.reject(error);
		}
	}

	async stop(): Promise<void> {
		this.logger.loading("Stopping bot...");

		try {
			// Cleanup cache service
			this.cache.destroy();

			if (this.client.isReady()) {
				await this.client.destroy();
			}

			this.logger.success("Bot stopped.");
			return Promise.resolve();
		} catch (error) {
			if (process.env.NODE_ENV === "development") throw error;
			this.logger.failure("Encountered an error while stopping the bot", error as Error);

			return Promise.reject(error);
		}
	}
}

// Create bot instance
const bot = new GovBot();

// Handle process events
process.on("SIGINT", async () => {
	await bot.stop();
	process.exit(0);
});

process.on("SIGTERM", async () => {
	await bot.stop();
	process.exit(0);
});

process.on("uncaughtException", async (error) => {
	bot.logger.error("Uncaught Exception:", error);
	await bot.stop();
	process.exit(1);
});

process.on("unhandledRejection", (reason, promise) => {
	bot.logger.error(`Unhandled Rejection at: ${promise} reason: ${reason}`);
});

// Start the bot
bot.start().catch((error) => {
	if (process.env.NODE_ENV === "development") {
		bot.logger.error("Failed to start the bot:", error);
		throw error;
	}

	bot.logger.failure("Failed to start the bot. Exiting.");
	process.exit(1);
});
