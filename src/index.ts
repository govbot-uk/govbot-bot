import { Client, GatewayIntentBits, Partials } from "discord.js";
import { type BotConfig, ConfigManager } from "./config";
import { Logger } from "./logger";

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

interface Bot {
	client: Client;
	cache: Map<string, CacheValue>;
	logger: Logger;
	config: BotConfig | null;
	feeds?: NewsFeed[];

	start(): Promise<void>;
	stop(): Promise<void>;
}

class GovBot implements Bot {
	client: Client;
	cache: Map<string, CacheValue>;
	database: Database | null;
	logger: Logger;
	config: BotConfig | null = null;
	feeds: NewsFeed[] = [];

	constructor() {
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
		this.cache = new Map();
		this.database = null;
		this.logger = Logger.create("GovBot");

		this.feeds = [];
	}

	async start() {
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
			this.logger.success(`Bot logged in as ${this.client.user?.tag}`);

			return Promise.resolve();
		} catch (error) {
			if (process.env.NODE_ENV === "development") throw error;
			this.logger.failure("Encountered an error while starting the bot", error as Error);

			return Promise.reject(error);
		}
	}

	async stop() {
		this.logger.loading("Stopping bot...");

		try {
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

// Start the bot
bot.start().catch((error) => {
	if (process.env.NODE_ENV === "development") {
		bot.logger.error("Failed to start the bot:", error);
		throw error;
	}

	bot.logger.failure("Failed to start the bot. Exiting.");
	process.exit(1);
});
