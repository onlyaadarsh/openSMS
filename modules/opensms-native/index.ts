// Re-export the native module. On web, it will be resolved to OpenSmsNativeModule.web.ts
// and on native platforms to OpenSmsNativeModule.ts
export { default } from './src/OpenSmsNativeModule';
export * from './src/OpenSmsNative.types';
