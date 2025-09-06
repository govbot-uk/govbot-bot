import "reflect-metadata";
import type { CommandMetadata, OptionMetadata } from "./types";

const COMMAND_METADATA_KEY = Symbol("command");
const OPTION_METADATA_KEY = Symbol("options");

// Type for constructor functions
type Constructor<T = object> = new (...args: unknown[]) => T;

// Type for decorator target
interface DecoratorTarget {
	constructor: Constructor;
	[key: string]: unknown;
}

export function Command(metadata: CommandMetadata) {
	return <T extends Constructor>(target: T): T => {
		Reflect.defineMetadata(COMMAND_METADATA_KEY, metadata, target);
		return target;
	};
}

export function StringOption(
	name: string,
	description: string,
	required = false,
	autocomplete = false,
) {
	return (target: DecoratorTarget, propertyKey: string, parameterIndex: number): void => {
		const existingOptions = Reflect.getOwnMetadata(OPTION_METADATA_KEY, target, propertyKey) || [];
		existingOptions[parameterIndex] = {
			type: "string",
			name,
			description,
			required,
			autocomplete,
		} as OptionMetadata;
		Reflect.defineMetadata(OPTION_METADATA_KEY, existingOptions, target, propertyKey);
	};
}

export function ChannelOption(name: string, description: string, required = false) {
	return (target: DecoratorTarget, propertyKey: string, parameterIndex: number): void => {
		const existingOptions = Reflect.getOwnMetadata(OPTION_METADATA_KEY, target, propertyKey) || [];
		existingOptions[parameterIndex] = {
			type: "channel",
			name,
			description,
			required,
		} as OptionMetadata;
		Reflect.defineMetadata(OPTION_METADATA_KEY, existingOptions, target, propertyKey);
	};
}

export function UserOption(name: string, description: string, required = false) {
	return (target: DecoratorTarget, propertyKey: string, parameterIndex: number): void => {
		const existingOptions = Reflect.getOwnMetadata(OPTION_METADATA_KEY, target, propertyKey) || [];
		existingOptions[parameterIndex] = {
			type: "user",
			name,
			description,
			required,
		} as OptionMetadata;
		Reflect.defineMetadata(OPTION_METADATA_KEY, existingOptions, target, propertyKey);
	};
}

export function IntegerOption(name: string, description: string, required = false) {
	return (target: DecoratorTarget, propertyKey: string, parameterIndex: number): void => {
		const existingOptions = Reflect.getOwnMetadata(OPTION_METADATA_KEY, target, propertyKey) || [];
		existingOptions[parameterIndex] = {
			type: "integer",
			name,
			description,
			required,
		} as OptionMetadata;
		Reflect.defineMetadata(OPTION_METADATA_KEY, existingOptions, target, propertyKey);
	};
}

export function BooleanOption(name: string, description: string, required = false) {
	return (target: DecoratorTarget, propertyKey: string, parameterIndex: number): void => {
		const existingOptions = Reflect.getOwnMetadata(OPTION_METADATA_KEY, target, propertyKey) || [];
		existingOptions[parameterIndex] = {
			type: "boolean",
			name,
			description,
			required,
		} as OptionMetadata;
		Reflect.defineMetadata(OPTION_METADATA_KEY, existingOptions, target, propertyKey);
	};
}

export { COMMAND_METADATA_KEY, OPTION_METADATA_KEY };
