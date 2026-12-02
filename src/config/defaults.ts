import { ANALYTICS_CONFIG } from './analytics.config';
import { CATEGORIES_CONFIG } from './categories.config';
import { DB_CONFIG } from './db/db.config';
import { PARSER_CONFIG } from './parser/parser.config';
import { SERVICES_CONFIG } from './service/services.config';
import { UI_CONFIG } from './ui.config';

export const DEFAULT_CONFIG = {
  analytics: ANALYTICS_CONFIG,
  categories: CATEGORIES_CONFIG,
  parser: PARSER_CONFIG,
  services: SERVICES_CONFIG,
  db: DB_CONFIG,
  ui: UI_CONFIG,
};

export type AppConfig = typeof DEFAULT_CONFIG;

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Array<infer U>
    ? Array<U>
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};
