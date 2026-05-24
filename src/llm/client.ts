import Anthropic from "@anthropic-ai/sdk";
import { getEnv } from "../config/env.js";

const env = getEnv();

export const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
export const MODEL = env.ANTHROPIC_MODEL;
