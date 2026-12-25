import { isInside, splitExtension, type Folder } from './files.ts'

interface Props {
  folder: Folder
  current: string | undefined
  start: string | undefined
  errors: ReadonlyMap<string, number>   // 檔案的錯誤數量，沒有錯誤的檔案不在裡面
  onOpen: (path: string) => void
  onStart: (path: string | undefined) => void
  onCreate: (folder: string) => void
  onRename: (path: string, isFolder: boolean) => void
  onDelete: (path: string, isFolder: boolean) => void
}

export default function FileTree(props: Props) {
  const { folder, current, start, errors, onOpen, onStart, onCreate, onRename, onDelete } = props
  return (
    <ul className="file-tree">
      {folder.files.map(({ path, name }) => (
        <li key={path} className={`file-row ${path === current ? 'active' : ''}`}>
          <button className="file-name" title={path} aria-current={path === current} onClick={() => onOpen(path)}>
            <FileName name={name} />
          </button>
          {errors.has(path) && <span className="badge text-bg-danger" title="錯誤數量">{errors.get(path)}</span>}
          <Action icon="⚑" label={path === start ? '取消起點' : '設為起點'} pinned={path === start}
            onClick={() => onStart(path === start ? undefined : path)} />
          <Action icon="✎" label="改名或移動" onClick={() => onRename(path, false)} />
          <Action icon="×" label="刪除" onClick={() => onDelete(path, false)} />
        </li>
      ))}
      {folder.folders.map((child) => (
        <li key={child.path}>
          <details open>
            <summary className="file-row">
              <span className={`file-name ${[...errors.keys()].some((path) => isInside(path, child.path)) ? 'text-danger' : ''}`}>
                {child.name}/
              </span>
              <Action icon="+" label="在這裡新增檔案" onClick={() => onCreate(child.path)} />
              <Action icon="✎" label="改名或移動" onClick={() => onRename(child.path, true)} />
              <Action icon="×" label="刪除" onClick={() => onDelete(child.path, true)} />
            </summary>
            <FileTree {...props} folder={child} />
          </details>
        </li>
      ))}
    </ul>
  )
}

function FileName({ name }: { name: string }) {
  const [title, extension] = splitExtension(name)
  return <>{title}<span className="opacity-50">{extension}</span></>
}

function Action({ icon, label, pinned, onClick }: { icon: string; label: string; pinned?: boolean; onClick: () => void }) {
  return (
    <button className={`file-action ${pinned ? 'pinned' : ''}`} title={label} aria-label={label} onClick={onClick}>{icon}</button>
  )
}
