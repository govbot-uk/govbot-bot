import { z } from "zod";
import { Logger } from "./logger";

// Custom validation functions
const isValidUrl = (url: string): boolean => {
	try {
		new URL(url);
		return true;
	} catch {
		return false;
	}
};

const isValidTimeInterval = (interval: string): boolean => {
	// Matches patterns like: 1s, 30s, 5m, 1h, 2d
	const timePattern = /^(\d+)([smhd])$/;
	return timePattern.test(interval);
};

const isValidDiscordToken = (token: string): boolean => {
	// Discord bot tokens have a specific format: base64.base64.base64
	const tokenPattern = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
	return tokenPattern.test(token) && token.length >= 50;
};

// Zod schema for environment variables
const envSchema = z.object({
	DISCORD_TOKEN: z
		.string()
		.min(1, "Discord token cannot be empty")
		.refine(isValidDiscordToken, "Discord token must be in valid format (xxx.xxx.xxx)"),

	NEWS_SOURCES: z
		.string()
		.min(1, "News sources cannot be empty")
		.refine((sources) => {
			const sourceList = sources
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean);
			return sourceList.length > 0 && sourceList.every(isValidUrl);
		}, "All news sources must be valid URLs"),

	MAX_ARTICLES: z
		.string()
		.refine(
			(val) => !Number.isNaN(Number(val)) && Number(val) > 0 && Number(val) <= 100,
			"MAX_ARTICLES must be a positive number between 1 and 100",
		),

	FETCH_INTERVAL: z
		.string()
		.min(1, "Fetch interval cannot be empty")
		.refine(isValidTimeInterval, "Fetch interval must be in format like '5m', '1h', '30s', '2d'")
		.refine((interval) => {
			// Parse and validate minimum interval (at least 1 minute)
			const match = interval.match(/^(\d+)([smhd])$/);
			if (!match) return false;

			const [, num, unit] = match;
			const value = parseInt(num, 10);

			// Convert to seconds for comparison
			const multipliers = { s: 1, m: 60, h: 3600, d: 86400 };
			const seconds = value * multipliers[unit as keyof typeof multipliers];

			return seconds >= 60; // At least 1 minute
		}, "Fetch interval must be at least 1 minute"),
});

export interface BotConfig {
	discordToken: string;
	newsSources: string[];
	maxArticles: number;
	fetchInterval: string;
}

export class ConfigManager {
	private static instance: ConfigManager;
	private config: BotConfig | null = null;
	private logger: Logger;

	private constructor() {
		this.logger = Logger.create("ConfigManager");
	}

	static getInstance(): ConfigManager {
		if (!ConfigManager.instance) {
			ConfigManager.instance = new ConfigManager();
		}
		return ConfigManager.instance;
	}

	async loadConfig(): Promise<BotConfig> {
		if (this.config) return this.config;

		try {
			this.logger.loading("Loading configuration from environment variables...");

			// Validate environment variables
			const envResult = envSchema.safeParse(process.env);

			if (!envResult.success) {
				const errorMessages = envResult.error.issues.map(
					(err) => `${err.path.join(".")}: ${err.message}`,
				);
				throw new Error(`Environment validation failed:\n${errorMessages.join("\n")}`);
			}

			const env = envResult.data;

			// Parse and transform validated data
			const discordToken = env.DISCORD_TOKEN;
			const newsSources = env.NEWS_SOURCES.split(",")
				.map((s) => s.trim())
				.filter(Boolean);
			const maxArticles = parseInt(env.MAX_ARTICLES, 10);
			const fetchInterval = env.FETCH_INTERVAL;

			this.config = {
				discordToken,
				newsSources,
				maxArticles,
				fetchInterval,
			};

			if (process.env.NODE_ENV === "development") {
				this.logger.success(`Configuration loaded successfully`, {
					newsSourceCount: newsSources.length,
					maxArticles,
					fetchInterval,
					tokenValid: "✓",
				});
			}

			return this.config;
		} catch (error) {
			this.logger.error("Failed to load configuration:", error as Error);
			throw new Error("Configuration loading failed");
		}
	}

	// Clear cache to force reload
	clearCache(): void {
		this.config = null;
	}

	// Get current config without loading (returns null if not loaded)
	getCurrentConfig(): BotConfig | null {
		return this.config;
	}
}
