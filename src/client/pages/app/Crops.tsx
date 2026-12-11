import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Calendar, ImagePlus, MapPin, Pencil, Plus, Search, Sprout, Trash2, X } from "lucide-react";
import { del, get, post, put } from "../../api";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { Badge, Card, DemoBadge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Pagination, readImage, StatusBadge, useAsync, useConfirm, useToast } from "../../components/ui";
import { CATEGORIES, CROP_NAMES, GRADES, REGIONS, UNITS } from "../../consts";
import { axis, grid, tip } from "./Dashboard";

const blank = { name: "", category: "Vegetables", variety: "", quantity: "", unit: "ton", expected_price: "", quality_grade: "A", planting_date: "", harvest_date: "", expected_production: "", region: "", location: "", description: "", status: "available" };

export function CropForm({ open, onClose, crop, onSaved }: { open: boolean; onClose: () => void; crop?: any; onSaved: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [f, setF] = useState<any>(() => (crop ? { ...blank, ...Object.fromEntries(Object.entries(crop).map(([k, v]) => [k, v ?? ""])) } : blank));
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const addImages = async (files: FileList | null) => {
    for (const file of Array.from(files ?? []).slice(0, 6 - images.length)) {
      try { const d = await readImage(file); setImages((x) => [...x, d]); } catch (e: any) { toast("error", e.message); }
    }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErrs({});
    const body: any = {};
    for (const k of Object.keys(blank)) if (f[k] !== "" && f[k] != null) body[k] = ["quantity", "expected_price", "expected_production"].includes(k) ? Number(f[k]) : f[k];
    try {
      if (crop) { await put(`/crops/${crop.id}`, body); for (const img of images) await post(`/crops/${crop.id}/images`, { image: img }); }
      else await post("/crops", { ...body, images });
      toast("success", crop ? t("Crop updated") : t("Crop listed — the matching engine is now considering it."));
      onSaved(); onClose();
    } catch (x: any) { setErrs(x.details ?? {}); toast("error", x.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} wide title={crop ? t("Edit crop") : t("Add new crop")}
      footer={<><button className="btn-outline" onClick={onClose}>{t("Cancel")}</button><button className="btn-green" form="crop-form" disabled={busy}>{busy ? t("Saving…") : t("Save crop")}</button></>}>
      <form id="crop-form" onSubmit={save} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Field label={t("Crop name")} error={errs.name}><input className="input" list="crop-names" required value={f.name} onChange={set("name")} /><datalist id="crop-names">{CROP_NAMES.map((c) => <option key={c} value={c} />)}</datalist></Field>
        <Field label={t("Category")}><select className="input" value={f.category} onChange={set("category")}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select></Field>
        <Field label={t("Variety")}><input className="input" value={f.variety} onChange={set("variety")} /></Field>
        <Field label={t("Quantity")} error={errs.quantity}><input className="input" type="number" min="0" step="any" required value={f.quantity} onChange={set("quantity")} /></Field>
        <Field label={t("Unit")}><select className="input" value={f.unit} onChange={set("unit")}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></Field>
        <Field label={t("Expected price (USD per unit)")} error={errs.expected_price}><input className="input" type="number" min="0" step="any" required value={f.expected_price} onChange={set("expected_price")} /></Field>
        <Field label={t("Quality grade")}><select className="input" value={f.quality_grade} onChange={set("quality_grade")}>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></Field>
        <Field label={t("Planting date")}><input className="input" type="date" value={f.planting_date} onChange={set("planting_date")} /></Field>
        <Field label={t("Expected harvest date")} error={errs.harvest_date}><input className="input" type="date" value={f.harvest_date} onChange={set("harvest_date")} /></Field>
        <Field label={t("Expected production")} hint={t("Total expected yield, same unit")}><input className="input" type="number" min="0" step="any" value={f.expected_production} onChange={set("expected_production")} /></Field>
        <Field label={t("Region")}><select className="input" value={f.region} onChange={set("region")}><option value="">{t("Use my farm's region")}</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label={t("Farm location")}><input className="input" value={f.location} onChange={set("location")} placeholder={t("Village, district")} /></Field>
        {crop && <Field label={t("Status")}><select className="input" value={f.status} onChange={set("status")}>{["available", "reserved", "sold_out", "archived"].map((s) => <option key={s} value={s}>{t(s.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase()))}</option>)}</select></Field>}
        <div className="sm:col-span-2 lg:col-span-3"><Field label={t("Description")}><textarea className="input min-h-[80px]" maxLength={2000} value={f.description} onChange={set("description")} /></Field></div>
        <div className="sm:col-span-2 lg:col-span-3">
          <span className="label">{t("Images")} <span className="normal-case font-normal">({t("up to 6, JPG/PNG/WEBP")})</span></span>
          <div className="flex flex-wrap gap-3">
            {images.map((src, i) => <div key={i} className="relative"><img src={src} className="h-20 w-20 rounded-xl object-cover" alt="" /><button type="button" onClick={() => setImages(images.filter((_, j) => j !== i))} className="absolute -top-2 -end-2 h-6 w-6 rounded-full bg-white shadow grid place-items-center"><X className="h-3 w-3" /></button></div>)}
            <label className="h-20 w-20 rounded-xl border-2 border-dashed border-cream-200 grid place-items-center cursor-pointer hover:border-gold text-forest/40"><ImagePlus className="h-6 w-6" /><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="hidden" onChange={(e) => addImages(e.target.files)} /></label>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function CropCard({ c, showFarmer }: { c: any; showFarmer?: boolean }) {
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  return (
    <Link to={`/app/crops/${c.id}`} className="card overflow-hidden group hover:shadow-lg transition flex flex-col">
      <div className="h-36 bg-gradient-to-br from-forest to-forest-agri relative">
        {c.image ? <img src={c.image} alt={c.name} className="h-full w-full object-cover" /> : <div className="h-full grid place-items-center"><Sprout className="h-12 w-12 text-gold/50" /></div>}
        <div className="absolute top-2 start-2 flex gap-1"><StatusBadge status={c.status} />{c.is_demo && <DemoBadge />}</div>
        <div className="absolute top-2 end-2"><Badge tone="dark">{t("Grade")} {c.quality_grade}</Badge></div>
      </div>
      <div className="p-4 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2"><div><h3 className="font-semibold text-forest group-hover:text-forest-agri">{c.name}</h3><p className="text-xs text-forest/55">{c.variety ?? t(c.category)}</p></div><div className="text-end"><div className="font-bold text-forest">{fmtMoney(c.expected_price)}</div><div className="text-[10px] text-forest/50">/{c.unit}</div></div></div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-forest/65">
          <span className="flex items-center gap-1"><Sprout className="h-3.5 w-3.5" />{fmtNum(c.quantity)} {c.unit}</span>
          <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />{fmtDate(c.harvest_date)}</span>
          <span className="flex items-center gap-1 col-span-2"><MapPin className="h-3.5 w-3.5" />{c.region ?? c.location ?? "—"}</span>
        </div>
        {showFarmer && <div className="mt-3 pt-3 border-t border-cream-200 text-xs text-forest/60">{c.farm_name ?? c.farmer_name}</div>}
      </div>
    </Link>
  );
}

export function CropBrowser({ scope }: { scope: "mine" | "market" }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [q, setQ] = useState({ search: "", category: "", status: "", grade: "", region: "", sort: "newest", page: 1 });
  const [form, setForm] = useState(false);
  const { data, error, loading, reload } = useAsync(() => get("/crops", { ...q, pageSize: 24, scope: scope === "market" ? "market" : undefined }), [JSON.stringify(q)]);
  const up = (k: string) => (e: any) => setQ({ ...q, [k]: e.target.value, page: 1 });
  return (
    <>
      <PageHeader title={scope === "market" ? t("Crop Marketplace") : user!.role === "admin" ? t("Crop Management") : t("My Crops")} subtitle={scope === "market" ? t("Available crops listed by farmers across the network.") : t("Manage your listings, quantities, grades and harvest dates.")}
        crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: scope === "market" ? t("Marketplace") : t("Crops") }]}
        actions={user!.role === "farmer" && scope === "mine" ? <button className="btn-gold" onClick={() => setForm(true)}><Plus className="h-4 w-4" />{t("Add new crop")}</button> : undefined} />
      <div className="card p-3 mb-5 flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]"><Search className="h-4 w-4 absolute start-3 top-1/2 -translate-y-1/2 text-forest/40" /><input className="input ps-9" placeholder={t("Search name, variety or region")} value={q.search} onChange={up("search")} /></div>
        <select className="input !w-auto" value={q.category} onChange={up("category")}><option value="">{t("All categories")}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
        <select className="input !w-auto" value={q.grade} onChange={up("grade")}><option value="">{t("All grades")}</option>{GRADES.map((g) => <option key={g}>{g}</option>)}</select>
        <select className="input !w-auto" value={q.region} onChange={up("region")}><option value="">{t("All regions")}</option>{REGIONS.map((g) => <option key={g}>{g}</option>)}</select>
        {scope === "mine" && <select className="input !w-auto" value={q.status} onChange={up("status")}><option value="">{t("Any status")}</option>{["available", "reserved", "sold_out", "archived"].map((s) => <option key={s} value={s}>{t(s.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase()))}</option>)}</select>}
        <select className="input !w-auto" value={q.sort} onChange={up("sort")}><option value="newest">{t("Newest")}</option><option value="price">{t("Lowest price")}</option><option value="quantity">{t("Largest quantity")}</option><option value="harvest">{t("Earliest harvest")}</option></select>
      </div>
      {error && <ErrorBox error={error} retry={reload} />}
      {loading && !data ? <Loading /> : data?.items.length === 0 ? (
        <div className="card"><Empty icon={Sprout} title={t("No crops found")} body={scope === "mine" ? t("List your first crop so factories can find you.") : t("Try different filters.")} action={user!.role === "farmer" && scope === "mine" ? <button className="btn-gold" onClick={() => setForm(true)}><Plus className="h-4 w-4" />{t("Add new crop")}</button> : undefined} /></div>
      ) : (
        <>
          <div className={`grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 ${loading ? "opacity-60" : ""}`}>{data?.items.map((c: any) => <CropCard key={c.id} c={c} showFarmer={scope === "market" || user!.role === "admin"} />)}</div>
          {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => setQ({ ...q, page: p })} />}
        </>
      )}
      {form && <CropForm open onClose={() => setForm(false)} onSaved={reload} />}
    </>
  );
}
export default function Crops() { return <CropBrowser scope="mine" />; }

export function CropDetail() {
  const { id } = useParams();
  const { t, fmtNum, fmtMoney, fmtDate } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const { data, error, loading, reload } = useAsync(() => get(`/crops/${id}`), [id]);
  const [edit, setEdit] = useState(false);
  const [active, setActive] = useState(0);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const c = data.crop;
  const own = user!.role === "admin" || c.farmer_id === user!.id;
  const remove = async () => {
    if (!(await confirm({ title: t("Delete this crop?"), body: t("This permanently removes the listing, its images and pending offers. This cannot be undone."), danger: true, confirmText: t("Delete") }))) return;
    try { await del(`/crops/${c.id}`); toast("success", t("Crop deleted")); nav("/app/crops"); } catch (e: any) { toast("error", e.message); }
  };
  const removeImage = async (imgId: number) => { await del(`/crops/${c.id}/images/${imgId}`); setActive(0); reload(); };
  const addImage = async (files: FileList | null) => { try { for (const f of Array.from(files ?? [])) await post(`/crops/${c.id}/images`, { image: await readImage(f) }); reload(); } catch (e: any) { toast("error", e.message); } };
  return (
    <>
      <PageHeader title={<span className="flex items-center gap-3">{c.name}{c.is_demo && <DemoBadge />}</span>} subtitle={`${c.variety ?? ""} · ${t(c.category)} · ${c.farm_name ?? c.farmer_name}`}
        crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Crops"), to: user!.role === "factory" ? "/app/market" : "/app/crops" }, { label: c.name }]}
        actions={own ? <><button className="btn-outline" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" />{t("Edit")}</button><button className="btn-outline text-red-700" onClick={remove}><Trash2 className="h-4 w-4" />{t("Delete")}</button></> : undefined} />
      <div className="grid lg:grid-cols-[1.2fr_1fr] gap-6">
        <Card pad={false}>
          <div className="aspect-[16/10] bg-gradient-to-br from-forest to-forest-agri rounded-t-2xl overflow-hidden grid place-items-center">
            {data.images[active] ? <img src={data.images[active].data_url} className="h-full w-full object-cover" alt={c.name} /> : <Sprout className="h-16 w-16 text-gold/50" />}
          </div>
          <div className="p-4 flex flex-wrap gap-2">
            {data.images.map((im: any, i: number) => <div key={im.id} className="relative"><button onClick={() => setActive(i)}><img src={im.data_url} className={`h-16 w-16 rounded-lg object-cover ${i === active ? "ring-2 ring-gold" : ""}`} alt="" /></button>{own && <button onClick={() => removeImage(im.id)} className="absolute -top-2 -end-2 h-5 w-5 rounded-full bg-white shadow grid place-items-center" aria-label="Remove image"><X className="h-3 w-3" /></button>}</div>)}
            {own && data.images.length < 6 && <label className="h-16 w-16 rounded-lg border-2 border-dashed border-cream-200 grid place-items-center cursor-pointer hover:border-gold text-forest/40"><ImagePlus className="h-5 w-5" /><input type="file" accept="image/*" className="hidden" multiple onChange={(e) => addImage(e.target.files)} /></label>}
          </div>
        </Card>
        <div className="space-y-6">
          <Card title={t("Listing details")}>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
              {[[t("Status"), <StatusBadge status={c.status} />], [t("Quality grade"), <Badge tone="dark">{c.quality_grade}</Badge>], [t("Available quantity"), `${fmtNum(c.quantity)} ${c.unit}`], [t("Expected price"), `${fmtMoney(c.expected_price)} / ${c.unit}`], [t("Estimated value"), fmtMoney(c.quantity * c.expected_price)], [t("Expected production"), c.expected_production ? `${fmtNum(c.expected_production)} ${c.unit}` : "—"], [t("Planting date"), fmtDate(c.planting_date)], [t("Expected harvest date"), fmtDate(c.harvest_date)], [t("Region"), c.region ?? "—"], [t("Farm location"), c.location ?? "—"]].map(([k, v]: any) => <div key={k}><dt className="text-xs text-forest/50">{k}</dt><dd className="font-medium mt-0.5">{v}</dd></div>)}
            </dl>
            {c.description && <p className="text-sm text-forest/70 mt-4 pt-4 border-t border-cream-200">{c.description}</p>}
          </Card>
          <Card title={t("Historical production")} subtitle={t("This farmer's recorded output for {crop}", { crop: c.name })}>
            {data.history.length ? <ResponsiveContainer width="100%" height={180}><AreaChart data={data.history}>{grid}<XAxis dataKey="period" {...axis} /><YAxis {...axis} /><Tooltip {...tip} /><Area dataKey="quantity_tons" name={t("Tons")} stroke="#2D6A4F" fill="#2D6A4F22" /></AreaChart></ResponsiveContainer> : <Empty title={t("No history recorded yet")} />}
          </Card>
        </div>
      </div>
      {edit && <CropForm open crop={c} onClose={() => setEdit(false)} onSaved={reload} />}
    </>
  );
}
