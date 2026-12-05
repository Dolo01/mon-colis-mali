"""Tests de sécurité V2 sur un Postgres local (imitation de Supabase).
Usage : python3 v2_rls_test.py <socket_dir> <port> <db>"""
import subprocess, sys, uuid

SOCK, PORT, DB = sys.argv[1], sys.argv[2], sys.argv[3]
def psql(sql, as_user=None):
    pre = ""
    if as_user:
        pre = f"set local request.jwt.claims to '{{\"sub\":\"{as_user}\"}}'; set local role authenticated;"
    r = subprocess.run(["psql", "-h", SOCK, "-p", PORT, "-U", "postgres", "-d", DB, "-tA", "-q", "-v", "ON_ERROR_STOP=1",
                        "-c", f"begin; {pre} {sql}; commit;"], capture_output=True, text=True)
    if r.returncode != 0:
        msgs = [l for l in r.stderr.splitlines() if l.startswith("ERROR")]
        return "ERROR: " + (msgs[0] if msgs else r.stderr.strip())
    out = [l for l in r.stdout.strip().splitlines() if l.strip() and l.strip() not in ("SET",)]
    return out[-1] if out else ""

ids = {k: str(uuid.uuid4()) for k in ["sa", "gA", "agA", "gB", "c1", "c2", "c3"]}
TA, TB = str(uuid.uuid4()), str(uuid.uuid4())
seed = []
for k, v in ids.items():
    seed.append(f"insert into auth.users (id, email, raw_user_meta_data) values ('{v}', '{k}@t', '{{\"full_name\":\"{k}\",\"phone\":\"{k}\"}}')")
seed += [
    f"update public.profiles set platform_role='superadmin' where id='{ids['sa']}'",
    f"insert into public.tenants (id,name,slug) values ('{TA}','Sahel Express','sahel-express'),('{TB}','Bamako Fret','bamako-fret')",
    f"insert into public.tenant_subscriptions (tenant_id,plan,client_limit) values ('{TA}','essentiel',2),('{TB}','pro',150)",
    f"insert into public.tenant_members (tenant_id,user_id,role) values ('{TA}','{ids['gA']}','gerant'),('{TA}','{ids['agA']}','agent'),('{TB}','{ids['gB']}','gerant')",
    f"insert into public.lines (id,tenant_id,origin_country,origin_city) values ('11111111-1111-1111-1111-111111111111','{TA}','Chine','Guangzhou'),('22222222-2222-2222-2222-222222222222','{TB}','Dubaï','Deira')",
    f"insert into public.line_modes (line_id,mode,delay_label,price) values ('11111111-1111-1111-1111-111111111111','express','2 à 5 jours',9000),('22222222-2222-2222-2222-222222222222','fret','5 à 10 jours',7000)",
]
for s in seed:
    r = psql(s)
    assert not r.startswith("ERROR"), (s, r)

results = []
def check(name, got, expected):
    ok = (got == expected) if not callable(expected) else expected(got)
    results.append(ok)
    print(("✔" if ok else "✘"), name, "→", got)

err = lambda g: g.startswith("ERROR")
# Annuaire public
check("anonyme voit l'annuaire (2 transitaires)", psql("set local role anon; select count(*) from public.list_tenants()"), "2")
check("anonyme ne lit pas la table des transitaires", psql("set local role anon; select count(*) from public.tenants"), err)
# Client rejoint
check("client 1 rejoint Sahel", psql(f"select public.join_tenant('{TA}')", ids["c1"]), "")
check("client 1 voit 1 transitaire", psql("select count(*) from public.tenants", ids["c1"]), "1")
check("client 1 voit la ligne de Sahel seulement", psql("select string_agg(origin_country, ',') from public.lines", ids["c1"]), "Chine")
check("client 1 ne voit pas l'abonnement", psql("select count(*) from public.tenant_subscriptions", ids["c1"]), "0")
check("client 1 ne peut pas s'ajouter directement", psql(f"insert into public.client_tenants values ('{ids['c1']}','{TB}')", ids["c1"]), err)
check("client 2 rejoint Sahel (2/2)", psql(f"select public.join_tenant('{TA}')", ids["c2"]), "")
check("client 3 refusé : limite atteinte", psql(f"select public.join_tenant('{TA}')", ids["c3"]), lambda g: "accepte pas" in g)
check("Sahel disparaît de l'annuaire quand plein", psql("select count(*) from public.list_tenants()", ids["c3"]), "1")
check("client 3 rejoint Bamako Fret", psql(f"select public.join_tenant('{TB}')", ids["c3"]), "")
check("client ne devient pas super admin", psql(f"update public.profiles set platform_role='superadmin' where id='{ids['c1']}'", ids["c1"]), err)
check("client choisit son style", psql(f"update public.profiles set ui_style='billet' where id='{ids['c1']}'", ids["c1"]), "")
# Transitaires isolés
check("gérant A voit ses 2 clients", psql("select count(*) from public.client_tenants", ids["gA"]), "2")
check("gérant A ne voit pas le client de B", psql(f"select count(*) from public.profiles where id='{ids['c3']}'", ids["gA"]), "0")
check("gérant A voit le profil de son client", psql(f"select count(*) from public.profiles where id='{ids['c1']}'", ids["gA"]), "1")
check("gérant A ne voit pas le transitaire B", psql(f"select count(*) from public.tenants where id='{TB}'", ids["gA"]), "0")
check("gérant A ne voit pas les lignes de B", psql("select count(*) from public.lines", ids["gA"]), "1")
check("gérant A voit son abonnement", psql("select plan from public.tenant_subscriptions", ids["gA"]), "essentiel")
check("gérant A change un prix", psql("update public.line_modes set price=9500 where mode='express' returning price", ids["gA"]), "9500")
check("gérant A ne change pas les prix de B", psql("update public.line_modes set price=1 where mode='fret' returning price", ids["gA"]), "")
check("agent A ne change pas les prix", psql("update public.line_modes set price=1 where mode='express' returning price", ids["agA"]), "")
check("gérant A ne crée pas de ligne", psql(f"insert into public.lines (tenant_id,origin_country,origin_city) values ('{TA}','France','Paris')", ids["gA"]), err)
check("gérant A ne change pas sa visibilité", psql(f"update public.tenants set visible=false where id='{TA}'", ids["gA"]), err)
check("gérant A modifie son WhatsApp", psql(f"update public.tenants set whatsapp='+22370000000' where id='{TA}' returning whatsapp", ids["gA"]), "+22370000000")
check("gérant A ne s'auto-prolonge pas", psql(f"update public.tenant_subscriptions set client_limit=999 where tenant_id='{TA}'", ids["gA"]), err)
check("gérant A n'utilise pas les fonctions super admin", psql("select count(*) from public.sa_tenant_overview()", ids["gA"]), lambda g: "Réservé" in g)
check("gérant A termine sa 1re connexion (style billet)", psql(f"select public.finish_member_onboarding('{TA}','billet')", ids["gA"]), "")
check("le style du transitaire A est billet", psql(f"select ui_style from public.tenants where id='{TA}'", ids["gA"]), "billet")
check("gérant B ne touche pas A", psql(f"select public.finish_member_onboarding('{TA}','classique')", ids["gB"]), lambda g: "refusé" in g)
# Super admin
check("super admin voit les 2 transitaires", psql("select count(*) from public.sa_tenant_overview()", ids["sa"]), "2")
check("super admin voit le nombre de clients de A", psql(f"select clients from public.sa_tenant_overview() where id='{TA}'", ids["sa"]), "2")
check("super admin crée une ligne", psql(f"insert into public.lines (tenant_id,origin_country,origin_city) values ('{TA}','France','Paris') returning origin_country", ids["sa"]), "France")
check("super admin passe A en Pro (150)", psql(f"select public.sa_update_tenant('{TA}', true, 'actif', 'pro', 'mois', 150, null)", ids["sa"]), "")
check("client 3 peut maintenant rejoindre A", psql(f"select public.join_tenant('{TA}')", ids["c3"]), "")
check("super admin masque B : il quitte l'annuaire", psql(f"select public.sa_update_tenant('{TB}', false, 'actif', 'pro', 'mois', 150, null); select count(*) from public.list_tenants()", ids["sa"]), "1")

print(f"\n{sum(results)}/{len(results)} tests réussis")
sys.exit(0 if all(results) else 1)
