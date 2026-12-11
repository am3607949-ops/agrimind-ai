import { useState } from "react";
import { Camera, History, KeyRound, Save, ShieldCheck, Trash2 } from "lucide-react";
import { get, put } from "../../api";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { Avatar, Badge, Card, Field, Loading, PageHeader, readImage, Stars, useAsync, useToast } from "../../components/ui";
import { ROLE_LABEL } from "../../components/AppLayout";
import { REGIONS } from "../../consts";

export default function Profile() {
  const { user, setUser } = useAuth();
  const { t, fmtDate } = useI18n();
  const toast = useToast();
  const p = user!.profile ?? {};
  const [f, setF] = useState<any>({ name: user!.name, phone: user!.phone ?? "", company_name: p.company_name ?? "", farm_name: p.farm_name ?? "", industry: p.industry ?? "", region: p.region ?? "", city: p.city ?? "", bio: p.bio ?? "", years_experience: p.years_experience ?? "", monthly_capacity_tons: p.monthly_capacity_tons ?? "", service_regions: p.service_regions ?? "" });
  const [pw, setPw] = useState({ current: "", password: "" });
  const activity = useAsync(() => get("/profile/activity", { pageSize: 30 }), []);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const role = user!.role;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: any = { name: f.name, phone: f.phone, region: f.region || undefined, city: f.city, bio: f.bio };
    if (role === "farmer") Object.assign(body, { farm_name: f.farm_name, years_experience: f.years_experience === "" ? undefined : Number(f.years_experience) });
    if (role === "factory") Object.assign(body, { company_name: f.company_name, industry: f.industry, monthly_capacity_tons: f.monthly_capacity_tons === "" ? undefined : Number(f.monthly_capacity_tons) });
    if (role === "supplier") Object.assign(body, { company_name: f.company_name, service_regions: f.service_regions });
    try { setUser((await put("/profile", body)).user); toast("success", t("Profile saved")); activity.reload(); } catch (x: any) { toast("error", x.message); }
  };
  const avatar = async (file?: File, remove = false) => {
    try { const image = remove ? null : await readImage(file!, 400); setUser((await put("/profile/avatar", { image, asLogo: role === "factory" || role === "supplier" })).user); toast("success", t("Image updated")); } catch (x: any) { toast("error", x.message); }
  };
  const changePw = async (e: React.FormEvent) => { e.preventDefault(); try { await put("/profile/password", pw); setPw({ current: "", password: "" }); toast("success", t("Password changed. Other sessions were signed out.")); } catch (x: any) { toast("error", x.message); } };
  return (
    <>
      <PageHeader title={t("Profile & settings")} crumbs={[{ label: t("Dashboard"), to: "/app" }, { label: t("Profile") }]} />
      <div className="grid xl:grid-cols-[320px_1fr] gap-6">
        <div className="space-y-6">
          <Card>
            <div className="flex flex-col items-center text-center">
              <div className="relative"><Avatar name={user!.name} src={user!.avatar} size={96} /><label className="absolute bottom-0 end-0 h-8 w-8 rounded-full bg-gold grid place-items-center cursor-pointer shadow"><Camera className="h-4 w-4 text-forest-dark" /><input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && avatar(e.target.files[0])} /></label></div>
              {user!.avatar && <button className="text-xs text-red-700 mt-2 flex items-center gap-1" onClick={() => avatar(undefined, true)}><Trash2 className="h-3 w-3" />{t("Remove image")}</button>}
              <h2 className="font-semibold text-lg mt-3">{user!.name}</h2>
              <p className="text-sm text-forest/55">{user!.email}</p>
              <div className="flex gap-2 mt-3 flex-wrap justify-center"><Badge tone="dark">{t(ROLE_LABEL[role])}</Badge>{user!.verified ? <Badge tone="green"><ShieldCheck className="h-3 w-3" />{t("Verified")}</Badge> : <Badge tone="gold">{t("Pending verification")}</Badge>}</div>
              <div className="mt-3"><Stars value={user!.rating.avg} /> <span className="text-xs text-forest/50">({user!.rating.count} {t("reviews")})</span></div>
              <p className="text-xs text-forest/45 mt-3">{t("Member since")} {fmtDate(user!.created_at)}</p>
              {(role === "factory" || role === "supplier") && <p className="text-[11px] text-forest/45 mt-2">{t("Your image is also used as your company logo.")}</p>}
            </div>
          </Card>
          <Card title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4" />{t("Change password")}</span>}>
            <form onSubmit={changePw} className="space-y-3">
              <Field label={t("Current password")}><input className="input" type="password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></Field>
              <Field label={t("New password")} hint={t("At least 8 characters with letters and numbers")}><input className="input" type="password" required value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} autoComplete="new-password" /></Field>
              <button className="btn-outline w-full">{t("Update password")}</button>
            </form>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title={t("Profile information")}>
            <form onSubmit={save} className="grid sm:grid-cols-2 gap-4">
              <Field label={t("Full name")}><input className="input" required value={f.name} onChange={set("name")} /></Field>
              <Field label={t("Phone")}><input className="input" value={f.phone} onChange={set("phone")} /></Field>
              {role === "farmer" && <><Field label={t("Farm name")}><input className="input" value={f.farm_name} onChange={set("farm_name")} /></Field><Field label={t("Years of experience")}><input className="input" type="number" min="0" value={f.years_experience} onChange={set("years_experience")} /></Field></>}
              {(role === "factory" || role === "supplier") && <Field label={t("Company name")}><input className="input" value={f.company_name} onChange={set("company_name")} /></Field>}
              {role === "factory" && <><Field label={t("Industry")}><input className="input" value={f.industry} onChange={set("industry")} /></Field><Field label={t("Monthly capacity (tons)")}><input className="input" type="number" min="0" value={f.monthly_capacity_tons} onChange={set("monthly_capacity_tons")} /></Field></>}
              {role !== "admin" && <><Field label={t("Region")} hint={t("Used to compute distances in matching")}><select className="input" value={f.region} onChange={set("region")}><option value="">—</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></Field><Field label={t("City")}><input className="input" value={f.city} onChange={set("city")} /></Field></>}
              {role === "supplier" && <div className="sm:col-span-2"><Field label={t("Service regions")} hint={t("Comma-separated list")}><input className="input" value={f.service_regions} onChange={set("service_regions")} /></Field></div>}
              {role !== "admin" && <div className="sm:col-span-2"><Field label={t("About")}><textarea className="input min-h-[90px]" value={f.bio} onChange={set("bio")} /></Field></div>}
              <div className="sm:col-span-2"><button className="btn-green"><Save className="h-4 w-4" />{t("Save profile")}</button></div>
            </form>
          </Card>
          <Card title={<span className="flex items-center gap-2"><History className="h-4 w-4" />{t("Your activity history")}</span>} pad={false}>
            {activity.loading && !activity.data ? <Loading /> : (
              <div className="overflow-x-auto max-h-96"><table className="tbl"><thead><tr><th>{t("Action")}</th><th>{t("Entity")}</th><th>{t("When")}</th></tr></thead><tbody>
                {activity.data?.items.map((a: any) => <tr key={a.id}><td className="font-mono text-xs">{a.action}</td><td className="text-xs">{a.entity ? `${a.entity}${a.entity_id ? ` #${a.entity_id}` : ""}` : "—"}</td><td className="text-xs text-forest/55">{new Date(a.created_at).toLocaleString()}</td></tr>)}
              </tbody></table></div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
