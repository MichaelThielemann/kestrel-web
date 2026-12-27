import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { parse } from 'vue/compiler-sfc'

const appDir = fileURLToPath(new URL('..', import.meta.url))
const BUILDER = 'utils/form-marks.ts'
const builderSource = readFileSync(join(appDir, BUILDER), 'utf8')
const BUILDERS = [...builderSource.matchAll(/^export (?:function|const) (\w+)/gm)].map(([, name = '']) => name)

const NOT_OF_A_FORM: Record<string, string> = {
  'components/BlockFields.vue': 'the marks of its one block',
  'components/field/Repeater.vue': 'the rows of one field',
  'composables/useRepeaterRowErrors.ts': 'the rows of one field',
  'composables/useRowDisclosure.ts': 'the rows of one field',
  'utils/edit-form.ts': 'the marks of one block',
  'utils/row-errors.ts': 'the rows of one field',
  'components/InsightsStepCard.vue': 'the error codes of a step',
  'utils/insights-graph.ts': 'the error codes of a step',
  'utils/render-failure.ts': 'a count',
  'pages/admin/system.vue': 'areas of the system',
}

const MARKS: ReadonlySet<string> = new Set(['errors', 'rowErrors', 'blockErrors'])
const BY_KEY: ReadonlySet<string> = new Set(['get', 'has', 'set', 'delete', 'size'])

const nameOf = (node: ts.Node): string | undefined => {
  if (ts.isIdentifier(node)) return node.text
  if (ts.isPropertyAccessExpression(node)) return node.name.text
  return ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)
    ? node.argumentExpression.text
    : undefined
}

const isMarks = (node: ts.Node): boolean => MARKS.has(nameOf(node) ?? '')

function readsMarks(node: ts.Node): node is ts.Expression {
  if (!isMarks(node)) return false
  const { parent } = node
  if (!ts.isIdentifier(node)) return true
  if (ts.isShorthandPropertyAssignment(parent)) return false
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === node
  if (
    ts.isPropertyAssignment(parent) ||
    ts.isBindingElement(parent) ||
    ts.isParameter(parent) ||
    ts.isVariableDeclaration(parent)
  )
    return parent.initializer === node
  return !ts.isTypeElement(parent) && !ts.isTypeQueryNode(parent) && !ts.isQualifiedName(parent)
}

function pastValueAndFallback(node: ts.Expression): ts.Expression {
  const { parent } = node
  if (ts.isParenthesizedExpression(parent) || ts.isNonNullExpression(parent)) return pastValueAndFallback(parent)
  if (ts.isPropertyAccessExpression(parent) && parent.name.text === 'value') return pastValueAndFallback(parent)
  return ts.isBinaryExpression(parent) &&
    parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
    parent.left === node
    ? pastValueAndFallback(parent)
    : node
}

const calls = (node: ts.Node, object: string, methods: readonly string[]): boolean =>
  ts.isCallExpression(node) &&
  ts.isPropertyAccessExpression(node.expression) &&
  node.expression.expression.getText() === object &&
  methods.includes(node.expression.name.text)

function listOfAll(marks: ts.Expression): ts.Expression {
  const { parent } = marks
  if (ts.isCallExpression(parent) && calls(parent, 'Object', ['keys', 'values', 'entries'])) return parent
  if (
    ts.isPropertyAccessExpression(parent) &&
    ts.isCallExpression(parent.parent) &&
    ['keys', 'values', 'entries'].includes(parent.name.text)
  )
    return listOfAll(parent.parent)
  return ts.isSpreadElement(parent) && ts.isArrayLiteralExpression(parent.parent) && parent.parent.elements.length === 1
    ? parent.parent
    : marks
}

function onlyClears(statement: ts.Statement): boolean {
  if (ts.isBlock(statement)) return statement.statements.every(onlyClears)
  if (ts.isIfStatement(statement)) return statement.elseStatement === undefined && onlyClears(statement.thenStatement)
  if (!ts.isExpressionStatement(statement)) return false
  const { expression } = statement
  if (calls(expression, 'Reflect', ['deleteProperty'])) return true
  return (
    ts.isBinaryExpression(expression) &&
    expression.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isElementAccessExpression(expression.left) &&
    isMarks(expression.left.expression) &&
    ts.isStringLiteral(expression.right) &&
    expression.right.text === ''
  )
}

function isReadByKeyWrittenOrHandedOn(node: ts.Expression): boolean {
  const marks = pastValueAndFallback(node)
  const { parent } = marks
  if (ts.isElementAccessExpression(parent)) return parent.expression === marks
  if (ts.isPropertyAccessExpression(parent) && BY_KEY.has(parent.name.text)) return true
  if (ts.isBinaryExpression(parent))
    return parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ? parent.left === marks
      : parent.operatorToken.kind === ts.SyntaxKind.InKeyword
  if (ts.isPropertyAssignment(parent)) return parent.name.getText() === nameOf(node)
  if (ts.isCallExpression(parent) && parent.arguments.includes(marks)) {
    if (calls(parent, 'Reflect', ['deleteProperty']) || BUILDERS.includes(parent.expression.getText())) return true
  }
  const list = listOfAll(marks)
  if (ts.isPropertyAccessExpression(list.parent)) return list !== marks && list.parent.name.text === 'some'
  return ts.isForOfStatement(list.parent) && list.parent.expression === list && onlyClears(list.parent.statement)
}

const renames = (node: ts.Node): boolean =>
  ts.isBindingElement(node) && node.propertyName !== undefined && MARKS.has(node.propertyName.getText())

function listsInScript(source: string): string[] {
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if (renames(node) || (readsMarks(node) && !isReadByKeyWrittenOrHandedOn(node))) found.push(node.parent.getText())
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true))
  return found
}

const IN_TEMPLATE =
  /\b(?:in|of)\s+(?:\w+\??\.)*(?:errors|rowErrors|blockErrors)\b(?!\S*\[)|Object\.\w+\((?:\w+\??\.)*(?:errors|rowErrors|blockErrors)\b/g

function listsIn(source: string, file = 'source.ts'): string[] {
  if (!file.endsWith('.vue')) return listsInScript(source)
  const { descriptor } = parse(source, { sourceMap: false })
  return [
    ...[descriptor.script, descriptor.scriptSetup].flatMap((script) => (script ? listsInScript(script.content) : [])),
    ...(descriptor.template?.content.match(IN_TEMPLATE) ?? []),
  ]
}

const sources = readdirSync(appDir, { recursive: true, encoding: 'utf8' }).filter(
  (name) => /\.(?:ts|vue)$/.test(name) && !name.endsWith('.test.ts'),
)

describe('the list of what a form marks', () => {
  it('is built in one place, which knows the order of the form, the held input and the hidden fields', () => {
    const found = sources.filter((name) => listsIn(readFileSync(join(appDir, name), 'utf8'), name).length > 0)
    expect(found.sort()).toEqual([BUILDER, ...Object.keys(NOT_OF_A_FORM)].sort())
  })

  it.each([
    'const keys = Object.keys(errors).filter((key) => errors[key])',
    'keys.push(...Object.keys(rowErrors))',
    'const names = Object.entries(form.errors)\n  .map(([name]) => name)',
    'return [...blockErrors.value].flatMap(([id]) => id)',
    'Array.from(ctx.blockErrors.value.keys()).join()',
    'for (const [name, cause] of Object.entries(errors)) {\n  if (cause) names.push(name)\n}',
    'for (const [id] of blockErrors.value) names.push(id)',
    'const marks = errors\nconst names = Object.keys(marks).map(label)',
    'const { errors: marks } = form',
    'const idsOf = (marks: Map<string, unknown>) => [...marks.keys()]\nidsOf(ctx.blockErrors.value)',
    'for (const name in errors) names.push(name)',
    'blockErrors.value.forEach((_, id) => names.push(id))',
    'const names = Object.keys(errors)',
    'const marks = computed(() => ctx.blockErrors.value)',
    'show({ marks: errors })',
    "Object.keys(form['errors'])",
    'const ids = new Set(ctx.blockErrors.value.keys())',
    'for (const name of Object.keys(errors)) {\n  Reflect.deleteProperty(errors, name)\n  names.push(name)\n}',
  ])('would find a second one: %s', (source) => {
    expect(listsIn(source)).not.toEqual([])
  })

  it.each([
    '<li v-for="(cause, name) in errors" :key="name">{{ cause }}</li>',
    '<li v-for="name of Object.keys(form.errors)" :key="name">{{ name }}</li>',
  ])('would find a second one in a template: %s', (template) => {
    expect(listsIn(`<template>${template}</template>`, 'Notice.vue')).not.toEqual([])
  })

  it.each([
    'for (const key of Object.keys(errors)) Reflect.deleteProperty(errors, key)',
    "for (const [name, cause] of Object.entries(errors)) if (cause === empty) errors[name] = ''",
    'const marked = Object.values(errors).some(Boolean) || blockErrors.value.size > 0',
    'const other = [...blockErrors.value.values()].some((marks) => marks.length > 0)',
    'const cause = errors[name] ?? rowErrors?.[name]',
    'blockErrors.value = new Map()',
    'return { errors, rowErrors: f.rowErrors, blockErrors: blockErrors.value }',
    'const ids = markedBlocks(ctx.blockErrors.value)',
  ])('leaves alone what only asks, clears, writes or hands on: %s', (source) => {
    expect(listsIn(source)).toEqual([])
  })
})
