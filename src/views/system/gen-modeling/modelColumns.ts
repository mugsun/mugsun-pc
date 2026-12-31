import { columnDefaultValue, type Model, type ModelColumn } from './ddlRiskGrader'

export const blankColumn = (): ModelColumn => ({
  columnName: '',
  columnComment: '',
  javaType: 'String',
  htmlType: 'input',
  isPk: 0,
  isInsert: 1,
  isEdit: 1,
  isList: 1,
  isQuery: 0,
  queryType: 'LIKE'
})

export const orderedColumns = (model: Model) =>
  model.columns.map((column, index) => {
    const { _origName, ...rest } = column
    if (rest.id != null && _origName && _origName !== rest.columnName)
      rest.columnNameOld = _origName
    return { ...rest, sort: index + 1 }
  })

export const columnSummary = (model: Model) =>
  model.columns
    .map((col, i) =>
      [
        i + 1,
        col.columnName,
        col.columnType || col.javaType,
        col.isRequired ? 'NOT NULL' : 'NULL',
        columnDefaultValue(col) !== undefined ? 'DEFAULT ' + col.columnDefault : '',
        col.columnComment
      ]
        .filter(Boolean)
        .join(' ')
    )
    .join('\n')
