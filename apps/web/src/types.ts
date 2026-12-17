import type { PracticeOptions } from './practice/types'

export interface Scope extends Pick<PracticeOptions, 'questionBankId' | 'questionBankIds' | 'chapterIds' | 'questionIds' | 'selectionKind'> {
  title: string
  count?: number
  collectionChip?: 'all' | 'repeat' | 'recent' | 'subjective' | 'pending' | 'practiced'
}
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number }
export type Named = { id: string; name: string }
export type Progress = { answeredCount: number; correctCount: number; wrongCount: number }
export type Subject = Named & { bankCount: number; questionCount: number; progress?: Progress; categories?: {collegeId?: string | null; majorId?: string | null; grade?: number | null}[] }
export type Bank = Named & { subjectId: string; activeQuestionCount: number; chapterCount?: number; description?: string; textbook?: string; progress?: Progress }
export type Chapter = Named & { questionCount: number; progress?: Progress }
export type Filters = { collegeId?: string; majorId?: string; grade?: string }
