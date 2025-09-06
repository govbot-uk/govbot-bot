export const LOG_LEVEL_ERROR = 0;
export const LOG_LEVEL_WARN = 1;
export const LOG_LEVEL_INFO = 2;
export const LOG_LEVEL_DEBUG = 3;
export const LOG_LEVEL_TRACE = 4;

export type LogLevel =
	| typeof LOG_LEVEL_ERROR
	| typeof LOG_LEVEL_WARN
	| typeof LOG_LEVEL_INFO
	| typeof LOG_LEVEL_DEBUG
	| typeof LOG_LEVEL_TRACE;

export const LogLevel = {
	ERROR: LOG_LEVEL_ERROR,
	WARN: LOG_LEVEL_WARN,
	INFO: LOG_LEVEL_INFO,
	DEBUG: LOG_LEVEL_DEBUG,
	TRACE: LOG_LEVEL_TRACE,
} as const;

export type LogMetadata = Record<string, string | number | boolean | null | undefined>;

export interface LogEntry {
	level: LogLevel;
	message: string;
	timestamp: Date;
	context?: string;
	metadata?: LogMetadata;
	error?: Error;
}

export class Logger {
	private static instance: Logger;
	private logLevel: LogLevel;
	private context: string;

	// ANSI color codes
	private static readonly colors = {
		reset: "\x1b[0m",
		bright: "\x1b[1m",
		dim: "\x1b[2m",
		red: "\x1b[31m",
		green: "\x1b[32m",
		yellow: "\x1b[33m",
		blue: "\x1b[34m",
		magenta: "\x1b[35m",
		cyan: "\x1b[36m",
		white: "\x1b[37m",
		gray: "\x1b[90m",
		bgRed: "\x1b[41m",
		bgYellow: "\x1b[43m",
		bgBlue: "\x1b[44m",
		bgGreen: "\x1b[42m",
	};

	private static readonly levelColors = {
		[LogLevel.ERROR]: Logger.colors.red,
		[LogLevel.WARN]: Logger.colors.yellow,
		[LogLevel.INFO]: Logger.colors.cyan,
		[LogLevel.DEBUG]: Logger.colors.magenta,
		[LogLevel.TRACE]: Logger.colors.gray,
	};

	private static readonly levelNames = {
		[LogLevel.ERROR]: "ERROR",
		[LogLevel.WARN]: "WARN ",
		[LogLevel.INFO]: "INFO ",
		[LogLevel.DEBUG]: "DEBUG",
		[LogLevel.TRACE]: "TRACE",
	};

	private constructor(context: string = "App", logLevel: LogLevel = LogLevel.INFO) {
		this.context = context;
		this.logLevel = process.env.NODE_ENV === "development" ? LogLevel.DEBUG : logLevel;
	}

	static getInstance(context?: string, logLevel?: LogLevel): Logger {
		if (!Logger.instance) {
			Logger.instance = new Logger(context, logLevel);
		}
		return Logger.instance;
	}

	static create(context: string, logLevel?: LogLevel): Logger {
		return new Logger(context, logLevel);
	}

	private formatTimestamp(date: Date): string {
		return date.toISOString().replace("T", " ").substring(0, 19);
	}

	private formatContext(context: string): string {
		const maxLength = 16;
		if (context.length > maxLength) {
			return `${context.substring(0, maxLength - 2)}..`;
		}
		
		// Center the context name within the max length
		const padding = maxLength - context.length;
		const leftPad = Math.floor(padding / 2);
		const rightPad = padding - leftPad;
		return ' '.repeat(leftPad) + context + ' '.repeat(rightPad);
	}

	private formatMessage(entry: LogEntry): string {
		const { level, message, timestamp, context, metadata, error } = entry;

		const timestampStr = this.formatTimestamp(timestamp);
		const levelName = Logger.levelNames[level];
		const levelColor = Logger.levelColors[level];
		const contextStr = this.formatContext(context || this.context);

		// Main log line
		let output = `${Logger.colors.gray}${timestampStr}${Logger.colors.reset} `;
		output += `${levelColor}${Logger.colors.bright}${levelName}${Logger.colors.reset} `;
		output += `${Logger.colors.blue}[${contextStr}]${Logger.colors.reset} `;
		output += `${message}`;

		// Add metadata if present
		if (metadata && Object.keys(metadata).length > 0) {
			output += `\n${Logger.colors.dim}${JSON.stringify(metadata, null, 2)}${Logger.colors.reset}`;
		}

		// Add error details if present
		if (error) {
			output += `\n${Logger.colors.red}${Logger.colors.bright}Error: ${error.message}${Logger.colors.reset}`;
			if (error.stack) {
				const stackLines = error.stack.split("\n").slice(1); // Remove first line (message)
				output += `\n${Logger.colors.gray}${stackLines.join("\n")}${Logger.colors.reset}`;
			}
		}

		return output;
	}

	private log(
		level: LogLevel,
		message: string,
		metadata?: LogMetadata,
		error?: Error,
		context?: string,
	): void {
		if (level > this.logLevel) return;

		const entry: LogEntry = {
			level,
			message,
			timestamp: new Date(),
			context: context || this.context,
			metadata,
			error,
		};

		const formattedMessage = this.formatMessage(entry);

		// Use appropriate console method
		switch (level) {
			case LogLevel.ERROR:
				console.error(formattedMessage);
				break;
			case LogLevel.WARN:
				console.warn(formattedMessage);
				break;
			default:
				console.log(formattedMessage);
				break;
		}
	}

	error(message: string, error?: Error, metadata?: LogMetadata): void {
		this.log(LogLevel.ERROR, message, metadata, error);
	}

	warn(message: string, metadata?: LogMetadata): void {
		this.log(LogLevel.WARN, message, metadata);
	}

	info(message: string, metadata?: LogMetadata): void {
		this.log(LogLevel.INFO, message, metadata);
	}

	debug(message: string, metadata?: LogMetadata): void {
		this.log(LogLevel.DEBUG, message, metadata);
	}

	trace(message: string, metadata?: LogMetadata): void {
		this.log(LogLevel.TRACE, message, metadata);
	}

	// Utility methods for special formatting
	success(message: string, metadata?: LogMetadata): void {
		const formattedMessage = `${Logger.colors.green}[OK]${Logger.colors.reset} ${message}`;
		this.log(LogLevel.INFO, formattedMessage, metadata);
	}

	failure(message: string, error?: Error, metadata?: LogMetadata): void {
		const formattedMessage = `${Logger.colors.red}[FAIL]${Logger.colors.reset} ${message}`;
		this.log(LogLevel.ERROR, formattedMessage, metadata, error);
	}

	loading(message: string, metadata?: LogMetadata): void {
		const formattedMessage = `${Logger.colors.yellow}[WAIT]${Logger.colors.reset} ${message}`;
		this.log(LogLevel.INFO, formattedMessage, metadata);
	}

	// Create child logger with different context
	child(context: string): Logger {
		return new Logger(context, this.logLevel);
	}

	// Set log level
	setLevel(level: LogLevel): void {
		this.logLevel = level;
	}

	getLevel(): LogLevel {
		return this.logLevel;
	}
}

// Export a default instance
export const logger = Logger.getInstance("GovBot");
