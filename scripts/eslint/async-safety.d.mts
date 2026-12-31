import type { Rule } from "eslint";
export function blockingRule(baseline?: Record<string, number>, root?: string): Rule.RuleModule;
export function blockingKey(file: string, api: string, text: string): string;
