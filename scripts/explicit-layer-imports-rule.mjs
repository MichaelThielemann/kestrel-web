import { relative, sep } from 'node:path'
import { importSpecifier, layerAutoImports, layerOf } from './layer-auto-imports.mjs'

function isUnresolved(reference) {
  return reference.resolved === null || reference.resolved.defs.length === 0
}

function declaresInScript(scopeManager, name) {
  return scopeManager.scopes.some(
    (scope) => (scope.type === 'module' || scope.type === 'global') && (scope.set.get(name)?.defs.length ?? 0) > 0,
  )
}

function keyName(key) {
  if (key.type === 'Identifier') return key.name
  return key.type === 'Literal' && typeof key.value === 'string' ? key.value : undefined
}

function memberNames(members) {
  return members
    .flatMap((member) =>
      member.type === 'TSPropertySignature' || member.type === 'TSMethodSignature' ? [keyName(member.key)] : [],
    )
    .filter((name) => name !== undefined)
}

function declaredTypeMembers(program, name) {
  for (const statement of program.body) {
    const declaration =
      statement.type === 'ExportNamedDeclaration' && statement.declaration ? statement.declaration : statement
    if (declaration.type === 'TSInterfaceDeclaration' && declaration.id.name === name)
      return memberNames(declaration.body.body)
    if (
      declaration.type === 'TSTypeAliasDeclaration' &&
      declaration.id.name === name &&
      declaration.typeAnnotation.type === 'TSTypeLiteral'
    )
      return memberNames(declaration.typeAnnotation.members)
  }
  return undefined
}

function propNamesOf(call, sourceCode) {
  const [runtime] = call.arguments
  if (runtime?.type === 'ObjectExpression')
    return runtime.properties
      .flatMap((property) => (property.type === 'Property' ? [keyName(property.key)] : []))
      .filter((name) => name !== undefined)
  if (runtime?.type === 'ArrayExpression')
    return runtime.elements.flatMap((element) =>
      element?.type === 'Literal' && typeof element.value === 'string' ? [element.value] : [],
    )
  const typeArgument = (call.typeArguments ?? call.typeParameters)?.params[0]
  if (typeArgument === undefined) return []
  if (typeArgument.type === 'TSTypeLiteral') return memberNames(typeArgument.members)
  if (typeArgument.type === 'TSTypeReference' && typeArgument.typeName.type === 'Identifier') {
    const local = declaredTypeMembers(sourceCode.ast, typeArgument.typeName.name)
    if (local !== undefined) return local
  }
  const services = sourceCode.parserServices
  const tsNode = services?.esTreeNodeToTSNodeMap?.get(typeArgument)
  if (services?.program === undefined || tsNode === undefined) return []
  const checker = services.program.getTypeChecker()
  return checker
    .getTypeFromTypeNode(tsNode)
    .getProperties()
    .map((property) => property.name)
}

/**
 * ESLint plugin whose `explicit-layer-imports` rule reports a name that layers/admin or layers/public use from a
 * layer's composables, utils or types through Nuxt auto-import instead of importing it.
 *
 * @returns {import('eslint').ESLint.Plugin}
 */
export function explicitLayerImportsPlugin(root) {
  const entries = layerAutoImports(root)

  const rule = {
    meta: {
      type: 'problem',
      schema: [],
      messages: {
        missing: '`{{name}}` is used through auto-import; import it from `{{specifier}}`.',
        unreachable: '`{{name}}` is used through auto-import from a layer this file may not import from.',
      },
    },
    create(context) {
      const file = relative(root, context.filename).split(sep).join('/')
      const layer = layerOf(file)
      if (layer !== 'admin' && layer !== 'public') return {}
      const { sourceCode } = context

      const report = (node, name) => {
        const entry = entries.get(name)
        if (entry === undefined || entry.path === file.replace(/\.[^.]+$/, '')) return
        const specifier = importSpecifier(file, entry)
        if (specifier === undefined) context.report({ node, messageId: 'unreachable', data: { name } })
        else context.report({ node, messageId: 'missing', data: { name, specifier } })
      }

      const props = new Set()

      const visitor = {
        CallExpression(node) {
          if (node.callee.type === 'Identifier' && node.callee.name === 'defineProps')
            for (const name of propNamesOf(node, sourceCode)) props.add(name)
        },
        'Program:exit'() {
          for (const scope of sourceCode.scopeManager.scopes) {
            for (const reference of scope.references) {
              if (reference.isValueReference !== false && isUnresolved(reference))
                report(reference.identifier, reference.identifier.name)
            }
          }
        },
      }

      const templateVisitor = sourceCode.parserServices?.defineTemplateBodyVisitor
      if (typeof templateVisitor !== 'function') return visitor
      return templateVisitor.call(
        sourceCode.parserServices,
        {
          VExpressionContainer(node) {
            for (const reference of node.references) {
              if (
                reference.variable === null &&
                !props.has(reference.id.name) &&
                !declaresInScript(sourceCode.scopeManager, reference.id.name)
              )
                report(reference.id, reference.id.name)
            }
          },
        },
        visitor,
      )
    },
  }

  return { rules: { 'explicit-layer-imports': rule } }
}
