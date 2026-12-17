export type Feedback = 'IMMEDIATE' | 'AFTER_FINISH'
export type Mode = 'practice' | 'test' | 'view' | 'order'
export type Assessment = 'CORRECT' | 'WRONG'
export type Outcome = Assessment | 'SELF_RATED' | 'UNANSWERED' | 'READ'
export interface PracticeOptions {
  questionBankId: string
  questionBankIds?: string[]
  chapterIds?: string[]
  questionIds?: string[]
  selectionKind?: 'NORMAL' | 'WRONG' | 'FAVORITE'
  collectionChip?: string
  title?: string
  mode?: 'practice' | 'test' | 'view'
  order?: 'order' | 'random'
  feedback?: Feedback
  count?: number | 'ALL'
  /** 分钟，0 为不限时 */
  duration?: number
}
export interface ScopePreview {
  availableCount: number
  selectedCount: number
  selectedQuestionIds: string[]
  contentVersion: number
  contentVersions: Record<string, number>
}
export interface Answer {
  optionKeys?: string[]
  value?: boolean
  text?: string
  blanks?: string[]
}
export interface Grading {
  correctAnswer?: string[] | null
  correctValue?: boolean | null
  referenceAnswer?: string | null
  explanation?: string | null
  blanks?: { answers: string[] }[] | null
  blankMatch?: { trimWhitespace?: boolean; ignoreCase?: boolean } | null
  scoringPoints?: string[] | null
}
export type ContentFormat = 'PLAIN_TEXT' | 'MARKDOWN'
export interface Question extends Grading {
  id: string
  revisionId: string
  revision: number
  type: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'FILL_BLANK' | 'READING' | 'MARKDOWN'
  stem: string
  options: { key: string; content: string }[]
  blankCount: number
  contentFormat: ContentFormat
  presentation: 'STANDARD' | 'CONCEPT' | 'CODE_WRITING' | 'CODE_ANALYSIS'
  codeLanguage?: string | null
  assetIds: string[]
  material?: { id: string; revisionId: string; passage: string; assetIds: string[]; contentFormat: ContentFormat } | null
  questionBankId: string
  questionBankName?: string | null
  subjectId?: string | null
  subjectName?: string | null
  chapterId?: string | null
  version: number
  status: string
}
export interface Item {
  itemId: string
  question: Question
  position: number
  answer: Answer | null
  confirmed: boolean
  marked: boolean
  outcome: Outcome | null
  selfAssessment: Assessment | null
  /** 仅揭晓后可读取 question 上的判题字段 */
  revealed: boolean
}
export interface Summary {
  totalCount: number
  answeredCount: number
  objective: { count: number; answered: number; correct: number; wrong: number; unanswered: number; accuracy: number | null; score: number | null }
  shortAnswer: { count: number; answered: number; rated: number; correct: number; wrong: number; unrated: number }
}
export interface PracticeRecord {
  id: string
  questionBankId: string
  title: string
  finishIntent?: boolean
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'CANCELLED'
  mode: Mode
  totalQuestions: number
  answeredCount: number
  createdAt: string
  durationSeconds: number
}
export interface SessionState extends PracticeRecord {
  guest: boolean
  items: Item[]
  currentIndex: number
  feedback: Feedback
  timeLimitSeconds: number | null
  favoriteQuestionIds: string[]
  summary: Summary | null
  submittedAt?: string
  paused: boolean
  /** 正在提交，或等待网络恢复重试。此时禁止修改答案。 */
  finishing: boolean
  /** 网络异常、账号变化、写入权转移时显示 */
  error: string
  options: PracticeOptions
}
export interface Session {
  getState(): SessionState
  subscribe(listener: () => void): () => void
  readDocument(itemId: string): void
  answer(value: Answer | null): void
  confirm(): void
  mark(): void
  go(index: number): void
  finish(): Promise<void>
  assess(itemId: string, value: Assessment): Promise<void>
  retry(): Promise<void>
  leave(): Promise<void>
  dispose(): void
}
