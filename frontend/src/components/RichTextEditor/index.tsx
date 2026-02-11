import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Placeholder from '@tiptap/extension-placeholder'
import { useEffect } from 'react'
import classNames from 'classnames'
import styles from './RichTextEditor.module.css'

interface RichTextEditorProps {
  content: string
  onChange?: (html: string) => void
  readOnly?: boolean
}

export function RichTextEditor({ content, onChange, readOnly = false }: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Placeholder.configure({
        placeholder: '在此输入纪要内容...',
      }),
    ],
    content,
    editable: !readOnly,
    onUpdate: ({ editor }) => {
      onChange?.(editor.getHTML())
    },
    editorProps: {
      attributes: {
        class: styles.editorInput, // TipTap 内部 contenteditable 容器类名
      },
    },
  })

  // 当外部 content 变化且与编辑器当前内容不一致时，更新编辑器
  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content)
    }
  }, [content, editor])

  // 监听 readOnly 变化
  useEffect(() => {
    editor?.setEditable(!readOnly)
  }, [readOnly, editor])

  if (!editor) {
    return null
  }

  return (
    <div className={classNames(styles.wrapper, { [styles.readOnly]: readOnly })}>
      {!readOnly && (
        <div className={styles.toolbar}>
          <button
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={classNames({ [styles.active]: editor.isActive('bold') })}
            title="加粗"
          >
            B
          </button>
          <button
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={classNames({ [styles.active]: editor.isActive('italic') })}
            title="斜体"
          >
            I
          </button>
          <button
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={classNames({ [styles.active]: editor.isActive('underline') })}
            title="下划线"
          >
            U
          </button>
          <div className={styles.divider} />
          <button
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            className={classNames({ [styles.active]: editor.isActive('heading', { level: 1 }) })}
            title="一级标题"
          >
            H1
          </button>
          <button
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            className={classNames({ [styles.active]: editor.isActive('heading', { level: 2 }) })}
            title="二级标题"
          >
            H2
          </button>
          <button
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            className={classNames({ [styles.active]: editor.isActive('heading', { level: 3 }) })}
            title="三级标题"
          >
            H3
          </button>
          <div className={styles.divider} />
          <button
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={classNames({ [styles.active]: editor.isActive('bulletList') })}
            title="无序列表"
          >
            • List
          </button>
          <button
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={classNames({ [styles.active]: editor.isActive('orderedList') })}
            title="有序列表"
          >
            1. List
          </button>
        </div>
      )}
      <EditorContent editor={editor} className={styles.content} />
    </div>
  )
}
