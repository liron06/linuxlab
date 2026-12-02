import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { cpp } from '@codemirror/lang-cpp'
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { Annotation, Compartment, EditorState, Transaction } from '@codemirror/state'
import { EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { useEffect, useRef } from 'react'
import { SOURCE_LIMIT } from './runner'

const sourceSync = Annotation.define<boolean>()

function editingMode(readOnly: boolean) {
  return [
    EditorState.readOnly.of(readOnly),
    EditorView.editable.of(!readOnly),
    EditorView.contentAttributes.of({ 'aria-readonly': String(readOnly), tabindex: '0' }),
  ]
}

const syntaxColors = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.meta, tags.processingInstruction], class: 'c-token-keyword' },
  { tag: [tags.typeName, tags.standard(tags.typeName)], class: 'c-token-type' },
  { tag: [tags.string, tags.character, tags.special(tags.string)], class: 'c-token-string' },
  { tag: [tags.number, tags.bool, tags.null], class: 'c-token-number' },
  { tag: tags.comment, class: 'c-token-comment' },
  { tag: [tags.function(tags.definition(tags.variableName)), tags.function(tags.variableName)], class: 'c-token-function' },
])

export function CSourceEditor({ label, value, readOnly, onChange }: {
  label: string
  value: string
  readOnly: boolean
  onChange: (source: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const lock = useRef(new Compartment()).current
  const change = useRef(onChange)

  useEffect(() => { change.current = onChange }, [onChange])

  useEffect(() => {
    if (!host.current) return
    const view = new EditorView({
      parent: host.current,
      extensions: [
        cpp(),
        syntaxHighlighting(syntaxColors),
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        bracketMatching(),
        indentOnInput(),
        indentUnit.of('    '),
        EditorState.tabSize.of(4),
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        lock.of(editingMode(false)),
        EditorView.contentAttributes.of({ 'aria-labelledby': label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
        EditorState.transactionFilter.of((transaction) =>
          transaction.docChanged && transaction.newDoc.length > SOURCE_LIMIT ? [] : transaction),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((transaction) => transaction.annotation(sourceSync))) {
            change.current(update.state.doc.toString())
          }
        }),
      ],
    })
    editor.current = view
    return () => {
      view.destroy()
      editor.current = null
    }
  }, [label, lock])

  useEffect(() => {
    const view = editor.current
    if (!view) return
    if (view.state.doc.toString() !== value) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        annotations: [sourceSync.of(true), Transaction.addToHistory.of(false)],
      })
    }
    if (view.state.readOnly !== readOnly) {
      view.dispatch({ effects: lock.reconfigure(editingMode(readOnly)) })
    }
  }, [label, lock, readOnly, value])

  return <div ref={host} className="c-source-editor" />
}
