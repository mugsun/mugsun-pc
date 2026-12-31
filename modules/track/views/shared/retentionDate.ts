/** 两个日期均来自租户日历。只比较日序，不引入浏览器时区。 */
export function isFutureRetentionDay(cohortDate: string, offset: number, tenantToday?: string) {
  return !!tenantToday && Date.parse(cohortDate) + offset * 86_400_000 > Date.parse(tenantToday)
}
