import type { components } from './openapi'

/**
 * 全局免导入契约类型：接口响应/分页/查询三件套。
 * 与 openapi 生成类型协同——业务实体走 openapi(ApiSchema)，信封/查询走此处契约。
 */
declare global {
  /** 后端统一响应 R<T>（request 层已解包 data，此为完整信封类型，供参考/类型守卫） */
  type ApiRes<T = unknown> = {
    code: number
    success: boolean
    msg: string
    data: T
    dataType?: string | null
  }

  /** mybatis-flex 分页体（request 解包后 api 直接返回此类型） */
  type PageRes<T = unknown> = {
    records: T[]
    totalRow: number
    pageNumber: number
    pageSize: number
  }

  /** 分页查询基参（后端 pageNum/pageSize） */
  type PageQuery = {
    pageNum?: number
    pageSize?: number
  }

  /** openapi 生成 schema 快捷取用：ApiSchema<'SysUser'> —— 后端字段变更自动跟随 */
  type ApiId = string | number
  type ApiRecord = Record<string, unknown>
  type ApiPageQuery = PageQuery & ApiRecord
  type ApiPageResult<T> = Omit<PageRes<T>, 'pageNumber'> & {
    pageNumber?: number
    total?: number
    totalPage?: number
    list?: T[]
  }

  // 只扩宽标识字段的数字分支。映射类型保留可选、只读、元组与空值。
  type ApiIdValue<T> = T extends number ? ApiId : ApiIdTree<T>
  type ApiIdList<T> = T extends readonly unknown[]
    ? { [I in keyof T]: ApiIdValue<T[I]> }
    : ApiIdTree<T>
  type ApiIdTree<T, Extra extends PropertyKey = never> = T extends object
    ? {
        [P in keyof T]: P extends 'id' | `${string}Id` | Extra
          ? ApiIdValue<T[P]>
          : P extends 'ids' | `${string}Ids`
            ? ApiIdList<T[P]>
            : ApiIdTree<T[P]>
      }
    : T

  // 非标准命名只对指定 schema 的直接属性生效，fileSize、时间戳等仍为数字。
  type ApiEntity<K extends keyof components['schemas']> = ApiIdTree<
    ApiSchema<K>,
    K extends 'SysAttach' ? 'createUser' : K extends 'SysFormData' ? 'submitter' : never
  >
  type ApiRow<K extends keyof components['schemas']> = ApiEntity<K> & { id: ApiId }

  type ApiSchema<K extends keyof components['schemas']> = components['schemas'][K]
}

export {}
