export interface ContentNode { text?: string; tag?: string; children?: ContentNode[]; token?: string; language?: string; raw?: string; href?: string; src?: string; title?: string; align?: 'left' | 'center' | 'right'; anchor?: string; start?: number; blankIndex?: number; assetId?: string; tex?: string; display?: boolean }
export function parseContent(source: string, format?: string, formulas?: boolean): ContentNode[]
export function parseBlankContent(source: string, format?: string, formulas?: boolean): ContentNode[]
export function plainText(nodes: ContentNode[]): string
export interface DocumentHeading { level: number; depth: number; title: string; anchor: string }
export function documentOutline(nodes: ContentNode[]): DocumentHeading[]
export function inlineImageIds(strings: (string | undefined)[], format?: string): string[]
export function rewriteInlineImages(source: string, format: string, resolve: (id: string) => string): string
export function codeTokens(source: string, language: string): ContentNode[]
export function containsImage(source: string): boolean
export function validateTeachingSections(source: string, format?: string): boolean
export function blankMarkers(source: string): string[]
export function contentMetadata(input: { type: string; contentFormat?: string; presentation?: string; codeLanguage?: string | null }): { contentFormat: 'PLAIN_TEXT' | 'MARKDOWN'; presentation: 'STANDARD' | 'CONCEPT' | 'CODE_ANALYSIS'; codeLanguage: null }
export const TEACHING_SECTIONS: string[]
export const LANGUAGES: string[]
