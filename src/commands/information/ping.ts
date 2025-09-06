import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { Command } from "../decorators";
import type { CommandContext, CommandHandler } from "../types";

interface PingResult {
	botLatency: number;
	apiLatency: number;
	timestamp: number;
	uptime: number | null;
	memoryUsage: number;
}

@Command({
	name: "ping",
	description: "Check bot and API latency",
	category: "information",
})
export class PingCommand implements CommandHandler {
	async execute(ctx: CommandContext): Promise<void> {
		const isProduction = process.env.NODE_ENV === "production" || __filename.includes("dist/");

		if (isProduction) {
            // Show a simplified response in production
			const startTime = performance.now();
			await new Promise((resolve) => setTimeout(resolve, 1));
			const endTime = performance.now();

			const botLatency = Math.round(endTime - startTime);
			const apiLatency = ctx.bot.client.ws.ping;

			const embed = new EmbedBuilder()
				.setTitle("🏓 Pong!")
				.setColor(this.getLatencyColor(botLatency, apiLatency))
				.addFields(
					{
						name: "Bot Latency",
						value: `${botLatency}ms`,
						inline: true,
					},
					{
						name: "API Latency",
						value: `${apiLatency}ms`,
						inline: true,
					},
					{
						name: "Status",
						value: this.getLatencyStatus(botLatency, apiLatency),
						inline: true,
					},
				)
				.setTimestamp();

			await ctx.interaction.editReply({
				embeds: [embed],
			});
			return;
		}

		// Development response
		// Record start time for bot latency measurement
		const startTime = Date.now();

		// Check cache first
		const cacheKey = "ping-result";
		const cacheNamespace = "system";
		const cachedResult = ctx.bot.cache.get<PingResult>(cacheKey, cacheNamespace);

		if (cachedResult && Date.now() - cachedResult.timestamp < 5000) {
			// Use cached result if less than 5 seconds old
			await this.sendPingResponse(ctx, cachedResult, true);
			return;
		}

		// Calculate latencies
		const botLatency = Date.now() - startTime;
		const apiLatency = ctx.bot.client.ws.ping;
		const uptime = ctx.bot.client.uptime;
		const memoryUsage = Math.round(process.memoryUsage().heapUsed / 1024 / 1024);

		const result: PingResult = {
			botLatency,
			apiLatency,
			timestamp: Date.now(),
			uptime,
			memoryUsage,
		};

		// Cache the result for 5 seconds
		ctx.bot.cache.set(cacheKey, result, {
			ttl: 5000,
			namespace: cacheNamespace,
		});

		await this.sendPingResponse(ctx, result, false);
	}

	private async sendPingResponse(
		ctx: CommandContext,
		result: PingResult,
		fromCache: boolean,
	): Promise<void> {
		const embed = new EmbedBuilder()
			.setTitle("🏓 Pong!")
			.setColor(this.getLatencyColor(result.botLatency, result.apiLatency))
			.addFields(
				{
					name: "🤖 Bot Latency",
					value: `${result.botLatency}ms`,
					inline: true,
				},
				{
					name: "🌐 API Latency",
					value: `${result.apiLatency}ms`,
					inline: true,
				},
				{
					name: "📊 Status",
					value: this.getLatencyStatus(result.botLatency, result.apiLatency),
					inline: true,
				},
				{
					name: "⏱️ Uptime",
					value: this.formatUptime(result.uptime),
					inline: true,
				},
				{
					name: "💾 Memory Usage",
					value: `${result.memoryUsage}MB`,
					inline: true,
				},
				{
					name: "🔗 WebSocket",
					value: ctx.bot.client.ws.status === 0 ? "🟢 Connected" : "🔴 Disconnected",
					inline: true,
				},
			)
			.setFooter({
				text: fromCache
					? `Cached result • Age: ${Math.floor((Date.now() - result.timestamp) / 1000)}s`
					: "Live measurement",
			})
			.setTimestamp();

		const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId("ping:refresh")
				.setLabel("🔄 Refresh")
				.setStyle(ButtonStyle.Secondary),
			new ButtonBuilder()
				.setCustomId("ping:details")
				.setLabel("📊 More Details")
				.setStyle(ButtonStyle.Primary),
			new ButtonBuilder()
				.setCustomId("ping:cache-stats")
				.setLabel("💾 Cache Stats")
				.setStyle(ButtonStyle.Secondary),
		);

		await ctx.interaction.editReply({
			content: "",
			embeds: [embed],
			components: [row],
		});
	}

	private getLatencyColor(botLatency: number, apiLatency: number): number {
		const avgLatency = (botLatency + apiLatency) / 2;

		if (avgLatency < 100) return 0x00ff00; // Green
		if (avgLatency < 200) return 0xffff00; // Yellow
		if (avgLatency < 500) return 0xff8800; // Orange
		return 0xff0000; // Red
	}

	private getLatencyStatus(botLatency: number, apiLatency: number): string {
		const avgLatency = (botLatency + apiLatency) / 2;

		if (avgLatency < 100) return "🟢 Excellent";
		if (avgLatency < 200) return "🟡 Good";
		if (avgLatency < 500) return "🟠 Fair";
		return "🔴 Poor";
	}

	private formatUptime(uptime: number | null): string {
		if (!uptime) return "Unknown";

		const seconds = Math.floor(uptime / 1000);
		const minutes = Math.floor(seconds / 60);
		const hours = Math.floor(minutes / 60);
		const days = Math.floor(hours / 24);

		if (days > 0) return `${days}d ${hours % 24}h ${minutes % 60}m`;
		if (hours > 0) return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
		if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
		return `${seconds}s`;
	}
}
