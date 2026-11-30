// src/config/defaults.ts
import { DB_CONFIG } from '../db/db.config';
import { PARSER_CONFIG } from '../parser/parser.config';
import { SERVICES_CONFIG } from '../services/services.config';

export const DEFAULT_CONFIG = {
  parser: PARSER_CONFIG,
  services: SERVICES_CONFIG,
  db: DB_CONFIG,
};

export type AppConfig = typeof DEFAULT_CONFIG;

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Array<infer U>
    ? Array<U>
    : T[K] extends object
    ? DeepPartial<T[K]>
    : T[K];
};