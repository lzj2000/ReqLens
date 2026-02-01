import type { DecryptionRule } from './src/shared/storage'

export const defaultRules: DecryptionRule[] = [
  // {
  //   id: 'default-base64',
  //   domainRegex: 'api\\.example\\.com',
  //   enabled: true,
  //   requestScript: `
  // // Base64 解密示例
  // try {
  //   return atob(input);
  // } catch (e) {
  //   return input;
  // }
  // `,
  //   responseScript: `
  // // Base64 解密示例
  // try {
  //   return atob(input);
  // } catch (e) {
  //   return input;
  // }
  // `,
  //   queryScript: `
  // // Query Parameters 解密示例
  // // input: Array<{name: string, value: string}>
  // // return: Array<{name: string, value: string}>
  // try {
  //   return input.map(q => ({
  //     name: q.name,
  //     value: atob(q.value)
  //   }));
  // } catch (e) {
  //   return input;
  // }
  // `
  // }
]
