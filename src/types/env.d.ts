/// <reference types="nativewind/types" />

declare module '*.css' {
  const css: Record<string, string>;
  export default css;
}

declare module '*.sql' {
  const sql: string;
  export default sql;
}

declare module '@drizzle/migrations' {
  const migrations: {
    journal: {
      entries: Array<{ idx: number; when: number; tag: string; breakpoints: boolean }>;
    };
    migrations: Record<string, string>;
  };
  export default migrations;
}
