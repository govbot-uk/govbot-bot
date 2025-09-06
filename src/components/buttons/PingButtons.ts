import {
	ActionRowBuilder,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	EmbedBuilder,
} from "discord.js";
import type { GovBot } from "../../index";

interface PingResult {
	botLatency: number;
	apiLatency: number;
	timestamp: number;
	uptime: number | null;
	memoryUsage: number;
}

export class PingButtonHandler {
	constructor(private bot: GovBot) {}

	async handleRefresh(interaction: ButtonInteraction): Promise<void> {
		await interaction.deferUpdate();

		try {
			// Force refresh by clearing cache
			this.bot.cache.delete("ping-result", "system");

			// Measure actual response time with real work
			const startTime = performance.now();

			// Do some actual work to measure response time
			await Promise.all([
				new Promise((resolve) => setTimeout(resolve, 1)),
				this.bot.cache.getStats(), // Some cache work
			]);

			const endTime = performance.now();
			const botLatency = Math.round(endTime - startTime);
			const apiLatency = this.bot.client.ws.ping;
			const memoryUsage = Math.round(process.memoryUsage().heapUsed / 1024 / 1024);

			const result: PingResult = {
				botLatency,
				apiLatency,
				timestamp: Date.now(),
				uptime: this.bot.client.uptime,
				memoryUsage,
			};

			// Cache for 5 seconds
			this.bot.cache.set("ping-result", result, {
				ttl: 5000,
				namespace: "system",
			});

			// Update the embed with new data
			const embed = new EmbedBuilder()
				.setTitle("🏓 Pong! (Refreshed)")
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
						value: this.bot.client.ws.status === 0 ? "🟢 Connected" : "🔴 Disconnected",
						inline: true,
					},
				)
				.setFooter({ text: "Freshly measured" })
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

			await interaction.editReply({
				embeds: [embed],
				components: [row],
			});
		} catch (error) {
			this.bot.logger.error("Error refreshing ping:", error as Error);

			await interaction.editReply({
				content: "❌ Failed to refresh ping data. Please try again.",
				embeds: [],
				components: [],
			});
		}
	}

	async handleDetails(interaction: ButtonInteraction): Promise<void> {
		try {
			const nodeVersion = process.version;
			const platform = process.platform;
			const architecture = process.arch;
			const guildCount = this.bot.client.guilds.cache.size;
			const userCount = this.bot.client.users.cache.size;
			const channelCount = this.bot.client.channels.cache.size;
			const memoryUsage = process.memoryUsage();

			const embed = new EmbedBuilder()
				.setTitle("📊 Detailed System Information")
				.setColor(0x0099ff)
				.addFields(
					{
						name: "🖥️ System Info",
						value: `**Platform:** ${platform}\n**Architecture:** ${architecture}\n**Node.js:** ${nodeVersion}`,
						inline: true,
					},
					{
						name: "📈 Memory Details",
						value: `**Heap Used:** ${Math.round(memoryUsage.heapUsed / 1024 / 1024)}MB\n**Heap Total:** ${Math.round(memoryUsage.heapTotal / 1024 / 1024)}MB\n**RSS:** ${Math.round(memoryUsage.rss / 1024 / 1024)}MB`,
						inline: true,
					},
					{
						name: "🏢 Discord Stats",
						value: `**Guilds:** ${guildCount}\n**Users:** ${userCount}\n**Channels:** ${channelCount}`,
						inline: true,
					},
					{
						name: "⚡ Performance",
						value: `**Process Uptime:** ${this.formatUptime(process.uptime() * 1000)}\n**Bot Uptime:** ${this.formatUptime(this.bot.client.uptime)}\n**PID:** ${process.pid}`,
						inline: false,
					},
				)
				.setFooter({ text: `Process ID: ${process.pid}` })
				.setTimestamp();

			await interaction.reply({
				embeds: [embed],
				ephemeral: true,
			});
		} catch (error) {
			this.bot.logger.error("Error showing ping details:", error as Error);

			await interaction.reply({
				content: "❌ Failed to load system details. Please try again.",
				ephemeral: true,
			});
		}
	}

	async handleCacheStats(interaction: ButtonInteraction): Promise<void> {
		try {
			const stats = this.bot.cache.getStats();
			const hitRate =
				stats.hits + stats.misses > 0
					? ((stats.hits / (stats.hits + stats.misses)) * 100).toFixed(1)
					: "0.0";

			const embed = new EmbedBuilder()
				.setTitle("💾 Cache Statistics")
				.setColor(0x9932cc)
				.addFields(
					{
						name: "📊 Cache Metrics",
						value: `**Total Entries:** ${stats.size}\n**Cache Hits:** ${stats.hits}\n**Cache Misses:** ${stats.misses}`,
						inline: true,
					},
					{
						name: "📈 Performance",
						value: `**Hit Rate:** ${hitRate}%\n**Evictions:** ${stats.evictions}\n**Efficiency:** ${stats.hits > stats.misses ? "🟢 Good" : "🟡 Fair"}`,
						inline: true,
					},
					{
						name: "🏷️ Namespaces",
						value:
							stats.namespaces.length > 0
								? stats.namespaces.map((ns) => `• ${ns}`).join("\n")
								: "No active namespaces",
						inline: false,
					},
				)
				.setFooter({ text: "Cache statistics since bot restart" })
				.setTimestamp();

			// Add action buttons for cache management
			const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId("cache:clear-expired")
					.setLabel("🧹 Clear Expired")
					.setStyle(ButtonStyle.Secondary),
				new ButtonBuilder()
					.setCustomId("cache:clear-all")
					.setLabel("🗑️ Clear All")
					.setStyle(ButtonStyle.Danger),
			);

			await interaction.reply({
				embeds: [embed],
				components: [row],
				ephemeral: true,
			});
		} catch (error) {
			this.bot.logger.error("Error showing cache stats:", error as Error);

			await interaction.reply({
				content: "❌ Failed to load cache statistics. Please try again.",
				ephemeral: true,
			});
		}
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
