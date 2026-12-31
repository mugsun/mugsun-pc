import type { fetchFormPage, fetchFormData } from '@/api/form'

export type FormRow = NonNullable<Awaited<ReturnType<typeof fetchFormPage>>['records']>[number]
export type SubmissionRow = NonNullable<
  Awaited<ReturnType<typeof fetchFormData>>['records']
>[number]
