"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { formatPhone } from "@/lib/format";
import {
  analyzeRows, buildGroups, decodeCsv, MAX_FILE_BYTES, MAX_ROWS, normalizeText, readRows,
  type Existing, type ImportResult, type ImportRow,
} from "@/lib/import";
import { importInvitationsAction } from "../../actions";

type Step = "upload" | "review" | "create" | "done";
type Filter = "all" | "errors" | "warnings" | "ready" | "excluded";

const STEPS = ["Subir", "Revisar", "Crear", "Enviar"];
const STEP_INDEX: Record<Step, number> = { upload: 0, review: 1, create: 2, done: 3 };
const BATCH_UNITS = 10;
const BATCH_ROWS = 150;
const LOST = "Se perdió la conexión. Puedes reintentar: lo que ya se guardó no se duplica.";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Steps({ step }: { step: Step }) {
  const current = STEP_INDEX[step];
  return (
    <ol className="steps" aria-label="Pasos de la importación">
      {STEPS.map((label, i) => (
        <li
          key={label}
          data-state={i < current ? "done" : i === current ? "current" : "next"}
          aria-current={i === current ? "step" : undefined}
        >
          <span aria-hidden="true">{i < current ? "✓" : i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

/** Lotes pequeños que nunca parten un grupo: cada invitación viaja completa. */
function toBatches(rows: ImportRow[]): ImportRow[][] {
  const units = new Map<string, ImportRow[]>();
  for (const row of rows) {
    const key = row.group ? `g:${normalizeText(row.group)}` : `p:${row.id}`;
    units.set(key, [...(units.get(key) ?? []), row]);
  }
  const batches: ImportRow[][] = [];
  let batch: ImportRow[] = [];
  let count = 0;
  for (const unit of units.values()) {
    if (batch.length && (count === BATCH_UNITS || batch.length + unit.length > BATCH_ROWS)) {
      batches.push(batch);
      batch = [];
      count = 0;
    }
    batch.push(...unit);
    count++;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

export function ImportFlow({ existing }: { existing: Existing }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [file, setFile] = useState<{ name: string; legacy: boolean } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, ImportResult>>({});
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  // El análisis se congela al empezar a crear, para que el resumen final no cambie
  // cuando la página recibe los datos nuevos.
  const [frozen, setFrozen] = useState<Existing | null>(null);
  const checks = useMemo(() => analyzeRows(rows, frozen ?? existing), [rows, frozen, existing]);
  const groups = useMemo(() => buildGroups(rows, checks), [rows, checks]);

  useEffect(() => {
    if (step !== "create") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [step]);

  async function load(selected: File | undefined) {
    setLoadError("");
    if (!selected) return;
    if (/\.(xlsx?|ods|numbers)$/i.test(selected.name)) {
      return setLoadError("Ese archivo es una hoja de cálculo. En Excel usa Archivo › Guardar como › «CSV UTF-8 (delimitado por comas)».");
    }
    if (!/\.(csv|txt)$/i.test(selected.name)) return setLoadError("El archivo debe tener extensión .csv.");
    if (selected.size > MAX_FILE_BYTES) return setLoadError("El archivo pesa más de 1 MB.");

    const { text, legacy } = decodeCsv(await selected.arrayBuffer());
    const read = readRows(text);
    if ("error" in read) return setLoadError(read.error);
    setRows(read.rows);
    setFile({ name: selected.name, legacy });
    setFilter("all");
    setEditing(null);
    setResults({});
    setFrozen(null);
    setStep("review");
  }

  const update = (id: string, patch: Partial<ImportRow>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const counts = useMemo(() => {
    const c = { all: rows.length, errors: 0, warnings: 0, ready: 0, excluded: 0 };
    for (const row of rows) {
      const check = checks.get(row.id)!;
      if (!row.include) c.excluded++;
      else if (!check.valid) c.errors++;
      else {
        c.ready++;
        if (check.warnings.length) c.warnings++;
      }
    }
    return c;
  }, [rows, checks]);

  const fixable = rows.filter((row) => row.include && checks.get(row.id)?.suggestion);

  const visible = rows.filter((row) => {
    const check = checks.get(row.id)!;
    if (filter === "errors") return row.include && !check.valid;
    if (filter === "warnings") return row.include && check.valid && check.warnings.length > 0;
    if (filter === "ready") return row.include && check.valid;
    if (filter === "excluded") return !row.include;
    return true;
  });

  async function run(target: ImportRow[]) {
    setStep("create");
    setProgress({ done: 0, total: target.length });
    let done = 0;
    for (const batch of toBatches(target)) {
      let batchResults: Record<string, ImportResult>;
      try {
        const response = await importInvitationsAction(
          batch.map(({ id, line, name, phone, group }) => ({ id, line, name, phone, group })),
        );
        batchResults =
          "error" in response
            ? Object.fromEntries(batch.map((row) => [row.id, { status: "failed", message: response.error }]))
            : response.results;
      } catch {
        batchResults = Object.fromEntries(batch.map((row) => [row.id, { status: "failed", message: LOST }]));
      }
      done += batch.length;
      setResults((previous) => ({ ...previous, ...batchResults }));
      setProgress({ done, total: target.length });
    }
    setStep("done");
    router.refresh();
  }

  function create() {
    const people = groups.reduce((sum, g) => sum + g.members.length, 0);
    const left = counts.errors + counts.excluded;
    const question =
      `Se crearán ${plural(groups.length, "invitación", "invitaciones")} para ${plural(people, "persona", "personas")}.` +
      (left ? `\n${plural(left, "fila con errores o excluida no se guardará", "filas con errores o excluidas no se guardarán")}.` : "") +
      "\n\n¿Continuar?";
    if (!window.confirm(question)) return;
    setFrozen(existing);
    const ids = new Set(groups.flatMap((g) => g.members.map((m) => m.rowId)));
    run(rows.filter((row) => ids.has(row.id)));
  }

  function reset() {
    setStep("upload");
    setRows([]);
    setFile(null);
    setResults({});
    setFrozen(null);
  }

  /* ---------- 1. Subir ---------- */
  if (step === "upload") {
    return (
      <>
        <Steps step={step} />
        <section className="panel-box requirements" aria-labelledby="req-title">
          <h2 id="req-title">Antes de subir el archivo</h2>
          <ul>
            <li>Formato <strong>CSV</strong>. Se aceptan tildes, ñ y caracteres especiales (mejor si es «CSV UTF-8»).</li>
            <li>
              La primera fila debe tener los títulos <code>nombre</code>, <code>telefono</code> y <code>grupo</code>.
            </li>
            <li>
              <strong>nombre</strong>: nombre completo de la persona. Obligatorio.
            </li>
            <li>
              <strong>telefono</strong>: WhatsApp con indicativo de país, por ejemplo <code>+57 300 123 4567</code>. Obligatorio
              para invitaciones individuales; en un grupo basta con que una persona lo tenga.
            </li>
            <li>
              <strong>grupo</strong>: opcional. Quienes compartan el mismo grupo (por ejemplo «Familia Gutiérrez») reciben una
              sola invitación y cada uno confirma por separado. Vacío = invitación individual.
            </li>
            <li>Hasta {MAX_ROWS} personas y 1 MB por archivo. Nada se guarda hasta que revises y confirmes.</li>
          </ul>
          <a className="button" href="/admin/importar/plantilla" download>Descargar plantilla</a>
        </section>

        <label
          className="dropzone"
          data-dragging={dragging || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            load(e.dataTransfer.files[0]);
          }}
        >
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              load(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <strong>Arrastra aquí el archivo CSV</strong>
          <span>o toca para seleccionarlo</span>
        </label>
        {loadError && <p className="error" role="alert">{loadError}</p>}
      </>
    );
  }

  /* ---------- 3. Crear (en curso) ---------- */
  if (step === "create") {
    const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
    return (
      <>
        <Steps step={step} />
        <section className="panel-box" aria-live="polite">
          <h2>Creando invitaciones…</h2>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <span style={{ width: `${percent}%` }} />
          </div>
          <p className="notice">
            {progress.done} de {plural(progress.total, "persona", "personas")}. No cierres esta página.
          </p>
        </section>
      </>
    );
  }

  /* ---------- 4. Resultado ---------- */
  if (step === "done") {
    const entries = rows.flatMap((row) => (results[row.id] ? [{ row, result: results[row.id] }] : []));
    const created = entries.filter((e) => e.result.status === "created");
    const skipped = entries.filter((e) => e.result.status === "skipped");
    const failed = entries.filter((e) => e.result.status === "failed");
    const invitations = new Set(created.map((e) => e.result.invitation)).size;
    const notSent = rows.length - entries.length;

    return (
      <>
        <Steps step={step} />
        <section className="panel-box" aria-live="polite">
          <h2>{failed.length ? "Importación terminada con algunos problemas" : "Importación terminada"}</h2>
          <div className="stats stats-4">
            <div className="stat"><strong>{invitations}</strong><span>Invitaciones creadas</span></div>
            <div className="stat"><strong>{created.length}</strong><span>Personas agregadas</span></div>
            <div className="stat"><strong>{skipped.length}</strong><span>Ya existían</span></div>
            <div className="stat"><strong>{failed.length}</strong><span>No se guardaron</span></div>
          </div>
          {created.length > 0 && (
            <p className="success">Cada invitación tiene su código y su enlace personal. Ya puedes enviarlas.</p>
          )}
          {skipped.length > 0 && (
            <p className="notice">
              {plural(skipped.length, "persona ya estaba", "personas ya estaban")} en el sistema: no se duplicó nada.
            </p>
          )}
          {notSent > 0 && (
            <p className="notice">
              {plural(notSent, "fila no se importó", "filas no se importaron")} por tener errores o estar excluidas. Puedes
              corregirlas en el archivo y subirlo otra vez: lo que ya se creó no se repetirá.
            </p>
          )}
        </section>

        {failed.length > 0 && (
          <section className="panel-box">
            <h2>No se guardaron</h2>
            <ul className="import-rows">
              {failed.map(({ row, result }) => (
                <li key={row.id} data-state="error">
                  <div>
                    <p className="row-line">Fila {row.line}{row.group ? ` · ${row.group}` : ""}</p>
                    <strong>{row.name}</strong>
                    <p className="error">{result.message}</p>
                  </div>
                </li>
              ))}
            </ul>
            <button className="button" onClick={() => run(failed.map((e) => e.row))}>
              Reintentar {plural(failed.length, "fila", "filas")}
            </button>
          </section>
        )}

        <div className="actions">
          <Link href="/admin/envio" className="button primary">Ir al envío</Link>
          <Link href="/admin/invitaciones" className="button">Ver invitaciones</Link>
          <button className="link-button" onClick={reset}>Importar otro archivo</button>
        </div>
      </>
    );
  }

  /* ---------- 2. Revisar ---------- */
  const people = groups.reduce((sum, g) => sum + g.members.length, 0);
  const groupCount = groups.filter((g) => g.type === "group").length;
  const tabs: { key: Filter; label: string }[] = [
    { key: "all", label: "Todas" },
    { key: "errors", label: "Con errores" },
    { key: "warnings", label: "Con avisos" },
    { key: "ready", label: "Listas" },
    { key: "excluded", label: "Excluidas" },
  ];

  return (
    <>
      <Steps step={step} />
      <p className="file-line">
        <span>{file?.name}</span>
        <button className="link-button" onClick={reset}>Cambiar archivo</button>
      </p>
      {file?.legacy && (
        <p className="notice" role="status">
          El archivo no estaba en UTF-8; lo leímos con la codificación de Excel para Windows. Revisa que las tildes y la ñ
          se vean bien. Si no, guárdalo como «CSV UTF-8».
        </p>
      )}

      <div className="stats stats-4">
        <div className="stat"><strong>{counts.all}</strong><span>Filas</span></div>
        <div className="stat"><strong>{counts.ready}</strong><span>Válidas</span></div>
        <div className="stat"><strong>{counts.errors}</strong><span>Con errores</span></div>
        <div className="stat"><strong>{counts.excluded}</strong><span>Excluidas</span></div>
      </div>

      <p className="notice plan">
        Se crearán <strong>{plural(groups.length, "invitación", "invitaciones")}</strong> para{" "}
        {plural(people, "persona", "personas")}
        {groupCount > 0 && <> ({plural(groupCount, "grupal", "grupales")}, {groups.length - groupCount} individuales)</>}.
        {counts.errors > 0 && " Las filas con errores no se guardarán: corrígelas o exclúyelas."}
      </p>

      {groups.length > 0 && (
        <details className="plan-list">
          <summary>Ver las invitaciones que se crearán</summary>
          <ul>
            {groups.map((g) => (
              <li key={g.members[0].rowId}>
                <strong>{g.name}</strong>{" "}
                <span className="notice">
                  {g.type === "group" ? `Grupal · ${g.members.map((m) => m.name).join(", ")}` : "Individual"}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {fixable.length > 0 && (
        <div className="fix-all">
          <p>
            {fixable.length === 1
              ? "1 número no tiene indicativo de país y parece un celular de Colombia."
              : `${fixable.length} números no tienen indicativo de país y parecen celulares de Colombia.`}
          </p>
          <button
            className="button"
            onClick={() => {
              const fixes = new Map(fixable.map((row) => [row.id, checks.get(row.id)!.suggestion!]));
              setRows((current) => current.map((row) => (fixes.has(row.id) ? { ...row, phone: fixes.get(row.id)! } : row)));
            }}
          >
            Agregar +57 a {plural(fixable.length, "número", "números")}
          </button>
        </div>
      )}

      <div className="tabs" role="group" aria-label="Filtrar filas">
        {tabs.map((tab) => (
          <button key={tab.key} aria-pressed={filter === tab.key} onClick={() => setFilter(tab.key)}>
            {tab.label} <span>{counts[tab.key]}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="notice empty">No hay filas en esta vista.</p>
      ) : (
        <ul className="import-rows">
          {visible.map((row) => {
            const check = checks.get(row.id)!;
            const state = !row.include ? "excluded" : check.valid ? (check.warnings.length ? "warning" : "ready") : "error";
            const isEditing = editing === row.id;
            return (
              <li key={row.id} data-state={state}>
                <input
                  type="checkbox"
                  checked={row.include}
                  onChange={(e) => update(row.id, { include: e.target.checked })}
                  aria-label={`Incluir fila ${row.line}${row.name ? ` (${row.name})` : ""}`}
                />
                <div>
                  <p className="row-line">
                    Fila {row.line}
                    {row.group && ` · ${row.group}`}
                    <span className="row-state">
                      {state === "excluded" ? "Excluida" : state === "error" ? "Con errores" : "Lista"}
                    </span>
                  </p>
                  {isEditing ? (
                    <form
                      className="row-edit"
                      onSubmit={(e) => {
                        e.preventDefault();
                        setEditing(null);
                      }}
                    >
                      <label className="field">
                        <span>Nombre</span>
                        <input value={row.name} maxLength={80} onChange={(e) => update(row.id, { name: e.target.value })} />
                      </label>
                      <label className="field">
                        <span>Teléfono</span>
                        <input
                          type="tel"
                          inputMode="tel"
                          placeholder="+57 300 123 4567"
                          value={row.phone}
                          onChange={(e) => update(row.id, { phone: e.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>Grupo (opcional)</span>
                        <input value={row.group} maxLength={80} onChange={(e) => update(row.id, { group: e.target.value })} />
                      </label>
                      <button className="button">Listo</button>
                    </form>
                  ) : (
                    <>
                      <strong>{row.name || "Sin nombre"}</strong>
                      <span className="row-phone">
                        {check.phone ? formatPhone(check.phone) : row.phone || "Sin teléfono"}
                      </span>
                    </>
                  )}
                  {row.include && check.errors.map((e) => <p key={e} className="error">{e}</p>)}
                  {row.include && check.warnings.map((w) => <p key={w} className="warning">{w}</p>)}
                  {row.include && check.suggestion && (
                    <button className="link-button" onClick={() => update(row.id, { phone: check.suggestion! })}>
                      Usar {formatPhone(check.suggestion)}
                    </button>
                  )}
                </div>
                {!isEditing && (
                  <button className="link-button" onClick={() => setEditing(row.id)}>Corregir</button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="actions sticky-actions">
        <button className="button primary" disabled={groups.length === 0} onClick={create}>
          Crear {plural(groups.length, "invitación", "invitaciones")}
        </button>
        <button className="link-button" onClick={reset}>Cancelar</button>
      </div>
    </>
  );
}
