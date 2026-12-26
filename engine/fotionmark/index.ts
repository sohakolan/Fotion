// FotionMark: the Markdown superset of Fotion. Standalone — no editor, DOM or package dependency.
// Layers: syntax (directives) → tree (parse/stringify) → schema (types, registry, validation) → blocks (declarations).
import { validate as validateWith, validateNode as validateNodeWith, type Diagnostic } from './schema/validate.ts';
import type { FotionNode, BlockNode } from './tree/document.ts';
import { blocks } from './blocks/index.ts';

export { parseDirective, parseAttributes, serializeAttributes, serializeContainer, serializeLeaf, directiveStart, withinParagraph, withinReach, longDelimiterRuns, type Directive, type Container, type Leaf, type Attributes } from './syntax/directives.ts';
export { parse, parseBlocks, stringify, stringifyBlocks, type FotionDocument, type FotionNode, type MarkdownNode, type BlockNode, type LeafNode } from './tree/document.ts';
export { readValue, writeValue, readAttributes, writeAttributes, type AttributeType, type AttributeTypes, type Value } from './schema/attributes.ts';
export { defineBlock, type BlockDefinition, type Content } from './schema/define-block.ts';
export { createRegistry, type Registry } from './schema/registry.ts';
export { hasErrors, type Diagnostic } from './schema/validate.ts';
export { blocks } from './blocks/index.ts';
export { dateFormats, formatDateValue, dateEnds, shiftDateValue, type DateFormat } from './database/properties.ts';
export { databaseCsv, parseCsv, databaseFromCsv, cellText, cellFromText } from './database/csv.ts';
export { rowOrder, moveRow, mirrorRelation, fileLink, isImageFile, contactHref, assignUniqueIds, formatUniqueId, uniquePrefix, numberFormats, formatNumber, numberDisplays, numberShare, type NumberDisplay, type NumberFormat } from './database/properties.ts';
export { propertyTypes, reservedKeys, defaultStatusOptions, readDatabase, readCell, writeCell, newPropertyId, nextOptionColor, updateProperty, addProperty, removeProperty, convertValue, optionNames, editOption, moveOption, replaceOption, conversionPreview, newDatabase, newBoardDatabase, newCalendarDatabase, type PropertyType, type PropertyOption, type Property, type CellValue, type DatabaseReading } from './database/properties.ts';
export { calculations, calculationsFor, parseCalc, writeCalc, calculate, rollupValue, type Calculation } from './database/calculate.ts';
export { formulaValue, formulaProblem, formulaPlain, formulaFunctions, renameInFormula, FormulaError, type FormulaValue, type FormulaContext } from './database/formula.ts';
export { operators, operatorsFor, parseFilter, filterJoin, writeFilter, relativeDates, resolveDay, parseSort, writeSort, queryRows, rowCell, type Operator, isFilterGroup, isComputed, type FilterRule, type FilterGroup, type FilterNode, type SortRule, type QueryRow } from './database/query.ts';

/** Validates a tree against the built-in registry. */
export const validate = (nodes: FotionNode[], registry = blocks): Diagnostic[] => validateWith(nodes, registry);
/** Validates one block (not its descendants) against the built-in registry. */
export const validateNode = (node: Exclude<FotionNode, { type: 'markdown' }>, parent?: BlockNode, registry = blocks): Diagnostic[] => validateNodeWith(node, registry, parent);
export { parseAssignments, parseCondition, assignedValues, isAssignable } from './database/assign.ts';
export { projectLink, turnOnLink, turnOffLink, relinkCopy, nestRows, reschedule, type ProjectLink } from './database/project.ts';
export { readAutomations, setAutomation, automationsFor, readActions, writeActions, type Automation, type Action } from './database/automation.ts';
export { formTexts, writeFormText, askedQuestions } from './database/form.ts';
export { formulaHelp, completeFormula, type FormulaChoice } from './database/formula-help.ts';
export { groupDates, canGroup, canJoin, groupKey, groupKeys, groupLabel, groupValue, type GroupDate } from './database/group.ts';
export { standardMarkdown } from './tree/standard.ts';
export { newSyncedId, syncedKey, syncedBlocks, syncedOriginal, syncedChanges, type SyncedBlock } from './tree/synced.ts';
