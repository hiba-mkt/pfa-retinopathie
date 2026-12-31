import { useEffect, useState } from "react";

const valid = (f) => f && ["image/jpeg", "image/png"].includes(f.type) && f.size > 0 && f.size <= 10 * 1024 * 1024;

function Thumb({ file, onRemove, onReplace }) {
  const [url, setUrl] = useState("");
  useEffect(() => { const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file]);
  return (
    <li>
      {url && <img src={url} alt="" />}
      <span title={file.name}>{file.name}</span>
      <label>Remplacer<input type="file" accept="image/jpeg,image/png" onChange={(e) => { onReplace(e.target.files[0]); e.target.value = ""; }} /></label>
      <button type="button" onClick={onRemove} aria-label={`Supprimer ${file.name}`}>Supprimer</button>
    </li>
  );
}

export default function Thumbs({ files, disabled, onChange, onError }) {
  if (!files.length) return null;
  const replace = (i, f) => (valid(f) ? onChange(files.map((x, j) => (j === i ? f : x))) : f && onError("Fichier non valide : JPG ou PNG de 10 Mo maximum."));
  return (
    <fieldset className="thumbs-list" disabled={disabled}>
      <ul>{files.map((f, i) => <Thumb key={`${i}-${f.name}-${f.lastModified}`} file={f} onReplace={(n) => replace(i, n)} onRemove={() => onChange(files.filter((_, j) => j !== i))} />)}</ul>
    </fieldset>
  );
}
