import { Logger } from "../logger";

export interface CacheEntry<T = unknown> {
	data: T;
	timestamp: number;
	ttl: number;
	namespace?: string;
}

export interface CacheOptions {
	ttl?: number; // Time to live in milliseconds
	namespace?: string;
	maxSize?: number;
}

export interface CacheStats {
	size: number;
	namespaces: string[];
	hits: number;
	misses: number;
	evictions: number;
}

export class CacheService {
	private cache = new Map<string, CacheEntry>();
	private logger = Logger.create("CacheService");
	private stats: CacheStats = {
		size: 0,
		namespaces: [],
		hits: 0,
		misses: 0,
		evictions: 0,
	};
	private cleanupInterval: NodeJS.Timeout;
	private maxSize: number;

	constructor(maxSize = 1000, cleanupIntervalMs = 60000) {
		this.maxSize = maxSize;

		// Auto-cleanup expired entries
		this.cleanupInterval = setInterval(() => {
			this.cleanup();
		}, cleanupIntervalMs);

		this.logger.debug(`Cache service initialized with max size: ${maxSize}`);
	}

	/**
	 * Set a cache entry
	 */
	set<T>(key: string, data: T, options: CacheOptions = {}): void {
		const {
			ttl = 300000, // 5 minutes default
			namespace = "default",
		} = options;

		const fullKey = this.buildKey(key, namespace);

		// Check if we need to evict entries
		if (this.cache.size >= this.maxSize) {
			this.evictOldest();
		}

		const entry: CacheEntry<T> = {
			data,
			timestamp: Date.now(),
			ttl,
			namespace,
		};

		this.cache.set(fullKey, entry);
		this.updateStats(namespace);

		this.logger.trace(`Cache SET: ${fullKey} (TTL: ${ttl}ms)`);
	}

	/**
	 * Get a cache entry
	 */
	get<T>(key: string, namespace = "default"): T | null {
		const fullKey = this.buildKey(key, namespace);
		const entry = this.cache.get(fullKey);

		if (!entry) {
			this.stats.misses++;
			this.logger.trace(`Cache MISS: ${fullKey}`);
			return null;
		}

		// Check if expired
		if (this.isExpired(entry)) {
			this.cache.delete(fullKey);
			this.stats.misses++;
			this.logger.trace(`Cache EXPIRED: ${fullKey}`);
			return null;
		}

		this.stats.hits++;
		this.logger.trace(`Cache HIT: ${fullKey}`);
		return entry.data as T;
	}

	/**
	 * Check if key exists and is not expired
	 */
	has(key: string, namespace = "default"): boolean {
		const fullKey = this.buildKey(key, namespace);
		const entry = this.cache.get(fullKey);

		if (!entry) return false;

		if (this.isExpired(entry)) {
			this.cache.delete(fullKey);
			return false;
		}

		return true;
	}

	/**
	 * Delete a cache entry
	 */
	delete(key: string, namespace = "default"): boolean {
		const fullKey = this.buildKey(key, namespace);
		const deleted = this.cache.delete(fullKey);

		if (deleted) {
			this.logger.trace(`Cache DELETE: ${fullKey}`);
		}

		return deleted;
	}

	/**
	 * Clear all entries in a namespace
	 */
	clearNamespace(namespace: string): number {
		let cleared = 0;

		for (const [key, entry] of this.cache.entries()) {
			if (entry.namespace === namespace) {
				this.cache.delete(key);
				cleared++;
			}
		}

		this.logger.debug(`Cleared ${cleared} entries from namespace: ${namespace}`);
		return cleared;
	}

	/**
	 * Clear all cache entries
	 */
	clear(): void {
		const size = this.cache.size;
		this.cache.clear();
		this.stats.size = 0;
		this.stats.namespaces = [];
		this.logger.debug(`Cleared all ${size} cache entries`);
	}

	/**
	 * Get cache statistics
	 */
	getStats(): CacheStats {
		return {
			...this.stats,
			size: this.cache.size,
			namespaces: [
				...new Set(Array.from(this.cache.values()).map((e) => e.namespace || "default")),
			],
		};
	}

	/**
	 * Get or set with a factory function
	 */
	async getOrSet<T>(
		key: string,
		factory: () => Promise<T> | T,
		options: CacheOptions = {},
	): Promise<T> {
		const existing = this.get<T>(key, options.namespace);

		if (existing !== null) {
			return existing;
		}

		const data = await factory();
		this.set(key, data, options);
		return data;
	}

	/**
	 * Memoize a function with caching
	 */
	memoize<TArgs extends unknown[], TReturn>(
		fn: (...args: TArgs) => Promise<TReturn> | TReturn,
		options: CacheOptions & { keyGenerator?: (...args: TArgs) => string } = {},
	) {
		const { keyGenerator = (...args) => JSON.stringify(args), ...cacheOptions } = options;

		return async (...args: TArgs): Promise<TReturn> => {
			const key = keyGenerator(...args);
			return this.getOrSet(key, () => fn(...args), cacheOptions);
		};
	}

	private buildKey(key: string, namespace: string): string {
		return `${namespace}:${key}`;
	}

	private isExpired(entry: CacheEntry): boolean {
		return Date.now() - entry.timestamp > entry.ttl;
	}

	private updateStats(namespace: string): void {
		if (!this.stats.namespaces.includes(namespace)) {
			this.stats.namespaces.push(namespace);
		}
	}

	private evictOldest(): void {
		let oldest: string | null = null;
		let oldestTime = Date.now();

		for (const [key, entry] of this.cache.entries()) {
			if (entry.timestamp < oldestTime) {
				oldestTime = entry.timestamp;
				oldest = key;
			}
		}

		if (oldest) {
			this.cache.delete(oldest);
			this.stats.evictions++;
			this.logger.debug(`Evicted oldest cache entry: ${oldest}`);
		}
	}

	private cleanup(): void {
		let cleaned = 0;

		for (const [key, entry] of this.cache.entries()) {
			if (this.isExpired(entry)) {
				this.cache.delete(key);
				cleaned++;
			}
		}

		if (cleaned > 0) {
			this.logger.debug(`Cleaned up ${cleaned} expired cache entries`);
		}
	}

	/**
	 * Manually clear expired entries and return count
	 */
	clearExpired(): number {
		let cleaned = 0;

		for (const [key, entry] of this.cache.entries()) {
			if (this.isExpired(entry)) {
				this.cache.delete(key);
				cleaned++;
			}
		}

		if (cleaned > 0) {
			this.logger.debug(`Manually cleaned up ${cleaned} expired cache entries`);
		}

		return cleaned;
	}

	/**
	 * Cleanup resources
	 */
	destroy(): void {
		if (this.cleanupInterval) {
			clearInterval(this.cleanupInterval);
		}
		this.clear();
		this.logger.debug("Cache service destroyed");
	}
}
