import { runHomeCellAccountThemes } from "./home-cell-account-themes.mjs";
import assert from "node:assert/strict";
import {programmeMock,runV41Browser} from "./v41-browser.mjs";
import {whatsappMock,runWhatsAppBrowser} from "./whatsapp-browser.mjs";
import {journeyMock,runJourneyBrowser} from "./journey-browser.mjs";
import {careV417Mock,runCareV417Browser,finishCareV417Browser} from "./care-v417-browser.mjs";
import {runFriendModeBrowser} from "./friend-mode-browser.mjs";
import {greetingsMock,runGreetingsBrowser} from "./greetings-browser.mjs";
import { createServer } from "node:http";
import { createHmac, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { runMemberBrowser } from "./member-browser.mjs";
import { runGuestBrowser } from "./guest-browser.mjs";
import { runGuestIntegration } from "./guest-integration.mjs";
import { runGatewayIntegration } from "./gateway-integration.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let rateMode = "allow";
let leaderRoles = null; // v4.12: make the signed-in user a Cell/Area Leader on the server
let ratePolicies = [];
const users = new Map([
  [
    "admin@example.test",
    {
      id: "11111111-1111-4111-8111-111111111111",
      role: "administrator",
      active: true,
    },
  ],
  [
    "viewer@example.test",
    {
      id: "22222222-2222-4222-8222-222222222222",
      role: "viewer",
      active: true,
    },
  ],
  [
    "editor@example.test",
    {
      id: "33333333-3333-4333-8333-333333333333",
      role: "editor",
      active: true,
    },
  ],
  [
    "outsider@example.test",
    { id: "44444444-4444-4444-8444-444444444444", role: null, active: true },
  ],
  [
    "inactive@example.test",
    {
      id: "55555555-5555-4555-8555-555555555555",
      role: "administrator",
      active: false,
    },
  ],
]);
const tokens = new Map(),
  refreshTokens = new Map();
const guests = new Map();
const bridgeSecret = "a".repeat(64);
const gatewayToken = "b".repeat(64);
let gatewayFault = null,
  authUserLookups = 0;
const members = new Map(),
  notes = new Map(),
  consentEvents = [];
let careWrites = 0,
  careUnavailable = false;
let memberWrites = 0,
  membersUnavailable = false;
let unavailable = false,
  refreshCount = 0;
function userData(email, user) {
  return {
    id: user.id,
    email,
    aud: "authenticated",
    role: "authenticated",
    app_metadata: {
      provider: "email",
      providers: ["email"],
      ...user.app_metadata,
    },
    phone: user.phone,
    user_metadata: { role: "administrator", ...user.user_metadata },
    created_at: "2026-10-01T00:00:00Z",
  };
}
function issueSession(email, user) {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      exp: expires,
      aud: "authenticated",
      role: "authenticated",
      email,
    }),
  ).toString("base64url");
  const token =
    header +
    "." +
    payload +
    "." +
    createHmac("sha256", "test-only-secret")
      .update(header + "." + payload)
      .digest("base64url");
  const refresh = "fixture-refresh-" + user.id;
  tokens.set(token, { email, user });
  refreshTokens.set(refresh, { email, user });
  return {
    access_token: token,
    refresh_token: refresh,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expires,
    user: userData(email, user),
  };
}
function json(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}
let directoryContact = {
  cell_id: "00000000-0000-4000-8000-000000000011",
  leader_details: "Kevin Iwuji Phone number: 07032621020",
  team_details: "",
  area_details: "Total Garden/Mokola",
  version: 1,
};
const phoneUsernames = new Map();
let nativePhoneAttempts = 0;
const leadershipAssignments = [];
const passwordOperations = new Map();
let passwordProviderFailure = false;
let passwordAuditFailure = false;
const reviewWrites=[];
let testNonAdmin = false;
const onboardingRoster = [
  {
    id: "00000000-0000-4000-8000-000000000301",
    other_names: "Existing",
    surname: "Onboard Member",
    phone: "+2348090011223",
    email: "existing.onboard@example.test",
    status: "member",
    archived_at: null,
  },
];
const onboardingWrites = [],
  transferDecisions = [],
  transferInbox = [];
let existingLeaderWrites = [],
  inviteCalls = 0;
const qaClassDate = new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const cfcPreview = {
  manager:false, canOrganize:true, name:"Grace",
  cohorts:[{id:"old",name:"Earlier group",starts_on:"2026-01-01"},{id:"new",name:"November group",starts_on:"2026-02-01"}],
  sessions:[{id:"cfc-preview",cohort_id:"new",lesson:3,held_on:qaClassDate,topic:"The Holy Spirit",venue:"Church annex"}],
  people:[
    ...["Adaeze Okafor","Chinedu Eze","Folake Adeyemi","Sarah Bello"].map((name,i)=>({id:"preview-"+i,name,cohorts:["new"],attendance:[]})),
    {id:"preview-makeup",name:"Samuel Bankole",phone:"+2348035550161",cohorts:["old"],attendance:[1,2,3,4,5,6,7].map(lesson=>({session_id:"preview-old-"+lesson,lesson,date:"2026-01-03",cohort_id:"old",status:lesson===3?"absent":"present"}))},
  ],
  leaders:[], candidates:[], teaching:[], baptisms:[],
};
const verifiedRows = new Map();
const memberChecks = [];
const setupKeys = new Map();
const mock = createServer(async (req, res) => {
  const url = new URL(req.url, "http://fixture.invalid");
  if (unavailable)
    return json(res, 503, { message: "Fixture temporarily unavailable" });
  const auth = tokens.get(
    (req.headers.authorization || "").replace(/^Bearer /i, ""),
  );
  if (url.pathname === "/auth/v1/admin/generate_link") {
    let raw = ""; for await(const c of req) raw+=c;
    const {email,type}=JSON.parse(raw);
    if(type!=="recovery" || !users.has(email))return json(res,400,{});
    const key=randomUUID();
    setupKeys.set(key,email);
    return json(res,200,{...userData(email,users.get(email)),hashed_token:key,verification_type:type});
  }
  if (url.pathname === "/auth/v1/verify") {
    let raw = ""; for await(const c of req) raw+=c;
    const {token_hash,type}=JSON.parse(raw);
    const email=setupKeys.get(token_hash);
    if(!email || type!=="recovery")return json(res,403,{message:"expired"});
    setupKeys.delete(token_hash);
    return json(res,200,issueSession(email,users.get(email)));
  }
  if(url.pathname==="/rest/v1/care_staff" && req.method==="POST"){
    if(auth?.user.role!=="administrator" || !auth.user.active)return json(res,403,{});
    let raw="";for await(const c of req)raw+=c;
    const row=JSON.parse(raw);
    const user=[...users.values()].find(u=>u.id===row.user_id);
    if(!user || user.role || row.display_name==="Force grant failure")return json(res,409,{});
    Object.assign(user,{role:row.role,active:row.is_active});
    return json(res,201,null);
  }
  if(url.pathname.startsWith("/auth/v1/admin/users/") && req.method==="DELETE"){
    for(const [email,user] of users)if(user.id===url.pathname.split("/").pop())users.delete(email);
    return json(res,200,{});
  }
  // v4.5 access checks: no fixture user is a module-only Coordinator.
  if (url.pathname === "/rest/v1/care_journey_roles") return json(res, 200, []);
  if (url.pathname === "/rest/v1/rpc/care_journey_restricted") return json(res, 200, false);
  if (await programmeMock(req,res,url,auth,json)) return;
  if (await whatsappMock(req,res,url,auth,json)) return;
  if (await careV417Mock(req,res,url,auth,json)) return;
  if (await journeyMock(req,res,url,auth,json)) return;
  if (await greetingsMock(req,res,url,auth,json)) return;
  if (
    req.headers.apikey === "sb_secret_hco_fixture_0123456789" &&
    url.pathname === "/rest/v1/care_members"
  ) {
    let rows = onboardingRoster.filter((m) =>
      ["id", "phone", "email"].every((k) => {
        const f = url.searchParams.get(k);
        return (
          !f || f === "eq." + m[k] || (f.startsWith("in.") && f.includes(m[k]))
        );
      }),
    );
    const filter = url.searchParams.get("or");
    if (filter) {
      const literal =
        filter.split(".ilike.%")[1]?.split("%")[0]?.toLowerCase() || "";
      rows = rows.filter((m) =>
        (m.other_names + " " + m.surname + " " + m.phone + " " + m.email)
          .toLowerCase()
          .includes(literal),
      );
    }
    res.setHeader(
      "Content-Range",
      "0-" + Math.max(rows.length - 1, 0) + "/" + rows.length,
    );
    return json(res, 200, rows);
  }
  if (
    req.headers.apikey === "sb_secret_hco_fixture_0123456789" &&
    url.pathname === "/rest/v1/care_guest_submissions"
  ) {
    res.setHeader("Content-Range", "0-0/0");
    return json(res, 200, []);
  }
  if (url.pathname === "/rest/v1/hco_member_cells") {
    const rows = [
      {
        member_id: onboardingRoster[0].id,
        cell_id: "00000000-0000-4000-8000-000000000099",
      },
    ];
    res.setHeader("Content-Range", "0-0/1");
    return json(res, 200, rows);
  }
  if (url.pathname === "/rest/v1/rpc/hco_import_review") {
    let raw="";
    for await(const c of req)raw+=c;
    const body=JSON.parse(raw);
    if(body.p_action!=="read"){reviewWrites.push(body); return json(res,200,{ok:true});}
    const section=body.p_data.section;
    const rows=section==="attendance"?[{section,id:"mark:3",revision:2,state:"open",title:"Example Person",context:"Example North",info:{date:"2026-07-19",service:"home_cell",first:1,second:2,left:"absent",right:"present"}}]:
      section==="finance"?[{section,id:"money:1",revision:1,state:"open",title:"Test North",context:"Sample",info:{income:15000,sent:0,expenses:250,retained:14000,variance:750,balanced:false}}]:[];
    return json(res,200,{counts:{attendance:99,finance:15,people:20,contacts:39,duplicates:8,visits:4,cells:17,history:0},rows,cells:[],done:0});
  }
  if (url.pathname === "/rest/v1/rpc/hco_member_verification") {
    let raw = "";
    for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    memberChecks.push(body);
    const {p_action, p_membership, p_data} = body;
    if (p_action === "list") return json(res,200,[...verifiedRows].map(([id,r])=>({
      id, verified:["yes","no"].includes(r.attending), needs_phone:!r.phone,
    })));
    if (p_action === "progress") return json(res,200,[
      {cell_id:"a",cell_name:"Garden East",area_name:"East Area",total:12,verified:9,missing_phone:3,stopped:1},
      {cell_id:"b",cell_name:"Garden West",area_name:"West Area",total:10,verified:10,missing_phone:0,stopped:0},
    ]);
    if(!verifiedRows.has(p_membership)) return json(res,403,{code:"42501",message:"denied"});
    if(p_action === "detail") return json(res,200,verifiedRows.get(p_membership));
    if(p_data.phone==="08015550123") return json(res,409,{code:"23505",message:"duplicate"});
    if(p_data.phone==="08015550124") return json(res,409,{code:"40001",message:"stale"});
    verifiedRows.set(p_membership,p_data);
    return json(res,200,{id:p_membership,verified:p_data.attending!=="unknown",needs_phone:!p_data.phone,
      surname:p_data.surname,other_names:p_data.other_names,phone:p_data.phone || null});
  }
  if (url.pathname === "/rest/v1/rpc/hco_onboard_members") {
    let raw = "";
    for await (const c of req) raw += c;
    const b = JSON.parse(raw);
    onboardingWrites.push(b.p_data);
    const result = b.p_data.rows.map((row) => {
      if (row.existing_id) {
        if (!transferInbox.length)
          transferInbox.push({
            id: randomUUID(),
            member_id: row.existing_id,
            member_name: "Existing Onboard Member",
            source_names: "Previous Cell",
            target_name: "Mokola Central",
            status: "pending",
            reason: b.p_data.reason,
            can_keep: true,
            can_move: true,
          });
        return { member_id: row.existing_id, action: "transfer_requested" };
      }
      const id = randomUUID();
      onboardingRoster.push({
        id,
        other_names: row.first,
        surname: row.last,
        phone: row.phone,
        email: row.email,
        status: "new_member",
        archived_at: null,
      });
      return { member_id: id, action: "created_and_assigned" };
    });
    return json(res, 200, result);
  }
  if (url.pathname === "/rest/v1/rpc/hco_transfer_inbox")
    return json(res, 200, { items: transferInbox, has_more: false });
  if (url.pathname === "/rest/v1/rpc/hco_transfer_decide") {
    let raw = "";
    for await (const c of req) raw += c;
    const b = JSON.parse(raw);
    transferDecisions.push(b);
    const t = transferInbox.find((t) => t.id === b.p_id);
    t.status = b.p_decision;
    t.decision_reason = b.p_reason;
    return json(res, 200, t);
  }
  if (url.pathname === "/auth/v1/token") {
    let text = "";
    for await (const chunk of req) text += chunk;
    const data = JSON.parse(text || "{}");
    if (url.searchParams.get("grant_type") === "refresh_token") {
      const existing = refreshTokens.get(data.refresh_token);
      if (!existing)
        return json(res, 400, {
          code: "refresh_token_not_found",
          message: "Invalid refresh token",
        });
      refreshCount++;
      return json(res, 200, issueSession(existing.email, existing.user));
    }
    if (data.phone) {
      nativePhoneAttempts++;
      return json(res, 400, {
        code: "phone_provider_disabled",
        message: "Phone provider disabled",
      });
    }
    const user =
      users.get(data.email) ||
      [...users.values()].find((u) => u.email === data.email);
    if (!user || data.password !== (user.password || "Fixture-password-123!"))
      return json(res, 400, {
        code: "invalid_credentials",
        message: "Invalid login credentials",
      });
    return json(res, 200, issueSession(data.email || user.phone, user));
  }
  if (url.pathname === "/auth/v1/user" && req.method === "PUT") {
    let raw = "";
    for await (const c of req) raw += c;
    const b = JSON.parse(raw);
    if (!auth) return json(res, 401, {});
    auth.user.password = b.password;
    return json(res, 200, userData(auth.email, auth.user));
  }
  if (
    url.pathname.startsWith("/auth/v1/admin/users/") &&
    req.method === "PUT"
  ) {
    let raw = "";
    for await (const c of req) raw += c;
    const b = JSON.parse(raw);
    const user = [...users.values()].find(
      (u) => u.id === url.pathname.split("/").pop(),
    );
    if (!user) return json(res, 404, {});
    if (b.password && passwordProviderFailure)
      return json(res, 503, {
        message: "fixture lost password acknowledgement",
      });
    Object.assign(user, b);
    return json(res, 200, userData(user.email, user));
  }
  if (
    url.pathname.startsWith("/auth/v1/admin/users/") &&
    req.method === "GET"
  ) {
    const user = [...users.values()].find(
      (u) => u.id === url.pathname.split("/").pop(),
    );
    return user
      ? json(res, 200, userData(user.email, user))
      : json(res, 404, { message: "User missing" });
  }
  if (url.pathname === "/auth/v1/user") authUserLookups++;
  if (url.pathname === "/auth/v1/user")
    return auth
      ? json(res, 200, userData(auth.email, auth.user))
      : json(res, 401, { code: "bad_jwt", message: "Invalid token" });
  if (url.pathname === "/auth/v1/logout") {
    if (auth) {
      tokens.delete((req.headers.authorization || "").replace(/^Bearer /i, ""));
      refreshTokens.delete("fixture-refresh-" + auth.user.id);
    }
    res.writeHead(204);
    return res.end();
  }
  if (url.pathname === "/auth/v1/admin/users" && req.method === "POST") {
    let raw = "";
    for await (const c of req) raw += c;
    const b = JSON.parse(raw);
    if(b.app_metadata?.office_setup_pending && users.has(b.email))
      return json(res,422,{message:"email exists",code:"email_exists"});
    const user = { id: randomUUID(), ...b };
    users.set(b.email || b.phone, user);
    return json(res, 200, userData(b.email, user));
  }
  if (url.pathname === "/auth/v1/admin/users")
    return json(res, 200, {
      users: [
        ...[...users.values()]
          .filter((u) => u.password)
          .map((u) => userData(u.email, u)),
        {
          id: "00000000-0000-4000-8000-000000000099",
          email: "known.leader@example.test",
        },
      ],
    });
  if (url.pathname === "/auth/v1/invite") {
    inviteCalls++;
    return json(res, 400, {
      message: "Unexpected invitation for existing account",
    });
  }
  if (url.pathname === "/rest/v1/rpc/care_cfc_read" && process.env.VBC_QA_STAGE === "C" && auth)
    return json(res, 200, cfcPreview);
  if (url.pathname === "/rest/v1/rpc/hco_rate_limit") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    ratePolicies.push(JSON.parse(raw));
    if (rateMode === "unavailable")
      return json(res, 503, { message: "fixture unavailable" });
    return json(res, 200, { allowed: rateMode !== "deny", retry_after: 300 });
  }
  if (url.pathname === "/rest/v1/rpc/hco_password_begin") {
    let raw = "";
    for await (const c of req) raw += c;
    const b = JSON.parse(raw);
    if (passwordOperations.has(b.p_request))
      return json(res, 409, { message: "HCO_RESET_ALREADY_REQUESTED" });
    const a = leadershipAssignments.find((x) => x.id === b.p_assignment);
    if (!a || a.user_id === b.p_actor)
      return json(res, 403, { message: "HCO_SELECT_OTHER_LEADER" });
    passwordOperations.set(b.p_request, { ...b, status: "pending" });
    return json(res, 200, { user_id: a.user_id });
  }
  if (url.pathname === "/rest/v1/rpc/hco_password_finish") {
    let raw = "";
    for await (const c of req) raw += c;
    const b = JSON.parse(raw);
    if (passwordAuditFailure)
      return json(res, 503, { message: "fixture audit unavailable" });
    passwordOperations.get(b.p_request).status = b.p_completed
      ? "completed"
      : "uncertain";
    return json(res, 200, null);
  }
  if (url.pathname === "/rest/v1/rpc/hco_session_allowed")
    return json(res, 200, false);
  if (
    [
      "/rest/v1/rpc/hco_leadership_write",
      "/rest/v1/rpc/hco_phone_leadership_write",
    ].includes(url.pathname)
  ) {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const b = JSON.parse(raw);
    if (b.p_action === "assign" || b.p_action === "add_role") {
      existingLeaderWrites.push(b);
      leadershipAssignments.push({
        id: randomUUID(),
        user_id: b.p_data.user_id,
        role: b.p_data.role,
        area_id: b.p_data.role === "cell_leader" ? null : b.p_data.area_id,
        cell_id: b.p_data.cell_id || null,
        active: true,
        created_at: new Date().toISOString(),
      });
    }
    if (b.p_action === "replace_role") {
      const a = leadershipAssignments.find(
        (x) => x.id === b.p_data.assignment_id,
      );
      Object.assign(a, {
        role: b.p_data.role,
        area_id: b.p_data.role === "cell_leader" ? null : b.p_data.area_id,
        cell_id: b.p_data.cell_id || null,
      });
    }
    if (b.p_action === "remove_role")
      leadershipAssignments.splice(
        leadershipAssignments.findIndex((x) => x.id === b.p_data.assignment_id),
        1,
      );
    if (b.p_data.phone) phoneUsernames.set(b.p_data.phone, b.p_data.user_id);
    return json(res, 200, { user_id: b.p_data.user_id, role: b.p_data.role });
  }
  if (url.pathname === "/rest/v1/hco_areas")
    return json(res, 200, [
      {
        id: "00000000-0000-4000-8000-000000000010",
        name: "Total Garden/Mokola",
      },
    ]);
  if (
    url.pathname === "/rest/v1/hco_cells" &&
    url.searchParams.get("id")?.startsWith("in.") &&
    url.searchParams.get("id").includes("000000000099")
  )
    return json(res, 200, [
      { id: "00000000-0000-4000-8000-000000000099", name: "Previous Cell" },
    ]);
  if (url.pathname === "/rest/v1/hco_cells")
    return json(res, 200, [
      {
        id: "00000000-0000-4000-8000-000000000011",
        area_id: "00000000-0000-4000-8000-000000000010",
        name: "Mokola Central",
        address: "Fixture address",
        meeting_day: 0,
        meeting_start: "18:00",
        meeting_end: "19:00",
      },
    ]);
  if (url.pathname === "/rest/v1/hco_directory_contacts")
    return json(res, 200, [directoryContact]);
  if (url.pathname === "/rest/v1/rpc/hco_directory_write") {
    let raw = "";
    for await (const c of req) raw += c;
    const b = JSON.parse(raw);
    directoryContact = { ...b.p_data, version: directoryContact.version + 1 };
    return json(res, 200, directoryContact);
  }
  if (url.pathname === "/rest/v1/hco_phone_usernames") {
    let rows = [...phoneUsernames].map(([phone, user_id]) => ({
      phone,
      user_id,
    }));
    const phone = url.searchParams.get("phone"),
      user = url.searchParams.get("user_id");
    if (phone) rows = rows.filter((x) => phone === "eq." + x.phone);
    if (user?.startsWith("in."))
      rows = rows.filter((x) => user.includes(x.user_id));
    return json(res, 200, rows);
  }
  if (
    url.pathname === "/rest/v1/hco_assignments" &&
    url.searchParams.get("id") !== "eq.legacy-phone-assignment"
  ) {
    let rows = leadershipAssignments;
    if (leaderRoles && url.searchParams.get("user_id")?.startsWith("eq."))
      return json(res, 200, leaderRoles.map((r) => ({ ...r, user_id: url.searchParams.get("user_id").slice(3) })));
    if (url.searchParams.has("user_id")) {
      const id = url.searchParams.get("user_id").slice(3);
      rows = testNonAdmin
        ? [
            {
              id: randomUUID(),
              user_id: id,
              role: "coordinator",
              area_id: "00000000-0000-4000-8000-000000000010",
            },
          ]
        : rows.filter((x) => x.user_id === id);
    }
    // Honour id=eq.<id> and single-object requests (.maybeSingle()).
    const idFilter = url.searchParams.get("id");
    if (idFilter?.startsWith("eq.")) rows = rows.filter((x) => x.id === idFilter.slice(3));
    if (String(req.headers.accept || "").includes("vnd.pgrst.object"))
      return rows.length
        ? json(res, 200, rows[0])
        : json(res, 406, { code: "PGRST116", message: "No rows" });
    return json(res, 200, rows);
  }
  if (
    url.pathname === "/rest/v1/hco_assignments" &&
    url.searchParams.get("id") === "eq.legacy-phone-assignment"
  )
    return json(res, 200, [
      { user_id: "00000000-0000-4000-8000-000000000077" },
    ]);
  if (url.pathname.startsWith("/rest/v1/hco_")) {
    return json(res, 200, []);
  }
  if (
    url.pathname === "/rest/v1/care_staff" &&
    req.headers.apikey === "sb_secret_hco_fixture_0123456789"
  )
    return json(
      res,
      200,
      testNonAdmin || leaderRoles ? [] : [{ role: "administrator", is_active: true }],
    );
  if (url.pathname === "/rest/v1/care_staff") {
    if (!auth) return json(res, 401, { message: "No access" });
    const user = auth.user;
    if (
      url.searchParams.has("user_id") &&
      url.searchParams.get("user_id").startsWith("in.")
    ) {
      if (!user.active || !user.role) return json(res, 403, { code: "42501" });
      const data = [...users.values()]
        .filter((u) => url.searchParams.get("user_id").includes(u.id))
        .map((u) => ({ user_id: u.id, display_name: "Care " + u.role }));
      return json(res, 200, data);
    }
    const data =
      user.active &&
      user.role &&
      url.searchParams.get("user_id") === "eq." + user.id
        ? [
            {
              user_id: user.id,
              display_name: "Care " + user.role,
              role: user.role,
              is_active: true,
            },
          ]
        : [];
    return json(res, 200, data);
  }
  if (
    ["/rest/v1/care_notes", "/rest/v1/care_consent_events"].includes(
      url.pathname,
    )
  ) {
    if (!auth?.user.active || !auth.user.role)
      return json(res, 403, { code: "42501" });
    if (careUnavailable) return json(res, 503, { code: "fixture_unavailable" });
    let rows = (
      url.pathname.endsWith("care_notes") ? [...notes.values()] : consentEvents
    ).filter(
      (row) => url.searchParams.get("member_id") === "eq." + row.member_id,
    );
    const date = url.pathname.endsWith("care_notes")
      ? "created_at"
      : "recorded_at";
    rows.sort(
      (a, b) => b[date].localeCompare(a[date]) || b.id.localeCompare(a.id),
    );
    const count = rows.length,
      offset = Number(url.searchParams.get("offset") || 0),
      limit = Number(url.searchParams.get("limit") || count);
    rows = rows.slice(offset, offset + limit);
    res.setHeader(
      "Content-Range",
      `${offset}-${offset + rows.length - 1}/${count}`,
    );
    return json(res, 200, rows);
  }
  if (url.pathname === "/rest/v1/care_guest_submissions") {
    if (!auth?.user.active || !auth.user.role)
      return json(res, 403, { code: "42501" });
    let rows = [...guests.values()].filter(
      (row) =>
        (!url.searchParams.has("id") ||
          url.searchParams.get("id") === "eq." + row.id) &&
        (!url.searchParams.has("review_status") ||
          url.searchParams.get("review_status") === "eq." + row.review_status),
    );
    const filter = url.searchParams.get("or");
    if (filter) {
      const literal =
        filter.split(".ilike.%")[1]?.split("%")[0]?.toLowerCase() || "";
      rows = rows.filter((row) =>
        [row.surname, row.other_names, row.email, row.phone].some((value) =>
          value?.toLowerCase().includes(literal),
        ),
      );
    }
    rows.sort(
      (a, b) =>
        b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
    );
    if ((req.headers.accept || "").includes("vnd.pgrst.object"))
      return rows.length === 1
        ? json(res, 200, rows[0])
        : json(res, 406, {
            code: "PGRST116",
            details: "The result contains 0 rows",
          });
    const total = rows.length,
      offset = Number(url.searchParams.get("offset") || 0),
      limit = Number(url.searchParams.get("limit") || total);
    rows = rows.slice(offset, offset + limit);
    res.setHeader(
      "Content-Range",
      `${offset}-${offset + rows.length - 1}/${total}`,
    );
    return json(res, 200, rows);
  }
  if (url.pathname === "/rest/v1/rpc/care_ingest_wordpress_gateway") {
    if (req.headers.apikey !== "sb_secret_fixture_0123456789")
      return json(res, 403, { code: "42501" });
    if (gatewayFault === "unavailable")
      return json(res, 503, { code: "fixture_unavailable" });
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const d = JSON.parse(raw);
    const old = [...guests.values()].find(
      (g) => g.submission_key === d.p_submission_key,
    );
    if (old)
      return old.gateway_payload_hash === d.p_payload_hash &&
        old.gateway_submitted_at === d.p_submitted_at
        ? json(res, 200, { id: old.id, duplicate: true })
        : json(res, 409, { code: "23505" });
    const stamp = new Date().toISOString(),
      id = randomUUID();
    guests.set(id, {
      ...d.p_guest,
      id,
      submission_key: d.p_submission_key,
      source: "wordpress",
      entered_by: null,
      consent_evidence: d.p_evidence,
      gateway_payload_hash: d.p_payload_hash,
      gateway_submitted_at: d.p_submitted_at,
      policy_version: "v1",
      created_at: stamp,
      updated_at: stamp,
      review_status: "pending",
      member_id: null,
      review_notes: null,
      reviewed_at: null,
      reviewed_by: null,
      _payload: JSON.stringify(d.p_guest),
    });
    if (gatewayFault === "lost_ack") {
      gatewayFault = null;
      return json(res, 503, { code: "fixture_lost_ack" });
    }
    return json(res, 200, { id, duplicate: false });
  }
  if (
    [
      "/rest/v1/rpc/care_record_guest",
      "/rest/v1/rpc/care_review_guest",
    ].includes(url.pathname)
  ) {
    const service = req.headers.apikey === "sb_secret_fixture_0123456789";
    if (
      (!service && !auth?.user.active) ||
      (!service && !["administrator", "editor"].includes(auth.user.role))
    )
      return json(res, 403, { code: "42501" });
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const d = JSON.parse(raw),
      timestamp = new Date(Date.now() + careWrites++).toISOString();
    if (url.pathname.endsWith("care_record_guest")) {
      const source = service ? "wordpress" : "manual",
        actor = service ? null : auth.user.id,
        serialized = JSON.stringify(d.p_guest);
      const old = [...guests.values()].find(
        (g) => g.submission_key === d.p_submission_key,
      );
      if (old)
        return old._payload === serialized &&
          old.consent_evidence === d.p_evidence &&
          old.entered_by === actor &&
          old.source === source
          ? json(res, 200, old)
          : json(res, 409, { code: "23505" });
      const g = {
        ...d.p_guest,
        id: randomUUID(),
        submission_key: d.p_submission_key,
        source,
        entered_by: actor,
        consent_evidence: d.p_evidence,
        policy_version: "v1",
        created_at: timestamp,
        updated_at: timestamp,
        review_status: "pending",
        member_id: null,
        review_notes: null,
        reviewed_at: null,
        reviewed_by: null,
        _payload: serialized,
      };
      guests.set(g.id, g);
      return json(res, 200, g);
    }
    if (service) return json(res, 403, { code: "42501" });
    const g = guests.get(d.p_guest_id);
    if (!g) return json(res, 404, { code: "P0002" });
    const desired = {
      create: "accepted",
      link: "duplicate",
      reject: "rejected",
    }[d.p_action];
    if (
      g.review_status === desired &&
      g.member_id === d.p_member_id &&
      g.reviewed_by === auth.user.id &&
      (g.review_notes || "") === d.p_review_notes
    )
      return json(res, 200, g);
    if (g.review_status !== "pending" || g.updated_at !== d.p_expected_version)
      return json(res, 409, { code: "40001" });
    if (d.p_action === "create") {
      if (
        members.has(d.p_member_id) ||
        [...members.values()].some(
          (m) => m.phone === g.phone || (g.email && m.email === g.email),
        )
      )
        return json(res, 409, { code: "23505" });
      const p = {
        updated_at: timestamp,
        evidence_note: g.consent_evidence,
        policy_version: g.policy_version,
      };
      for (const key of [
        "contact_consent",
        "email_opt_in",
        "sms_opt_in",
        "celebrations_opt_in",
        "programmes_opt_in",
        "newsletters_opt_in",
      ]) {
        p[key] = g[key];
        if (g[key])
          consentEvents.push({
            id: randomUUID(),
            member_id: d.p_member_id,
            preference: key,
            previous_value: false,
            new_value: true,
            source: g.source === "wordpress" ? "website" : "admin",
            policy_version: g.policy_version,
            evidence_note: g.consent_evidence,
            recorded_by: auth.user.id,
            recorded_at: timestamp,
          });
      }
      members.set(d.p_member_id, {
        ...g,
        id: d.p_member_id,
        other_names: g.other_names,
        surname: g.surname,
        status: "visitor",
        joined_on: g.visit_date,
        archived_at: null,
        created_by: auth.user.id,
        created_at: timestamp,
        updated_at: timestamp,
        care_preferences: p,
      });
    } else if (d.p_action === "link") {
      const m = members.get(d.p_member_id);
      if (!m || m.archived_at) return json(res, 404, { code: "P0002" });
      if (
        m.updated_at !== d.p_target_version ||
        (m.phone !== g.phone && (!g.email || m.email !== g.email))
      )
        return json(res, 409, { code: "40001" });
    }
    Object.assign(g, {
      review_status: desired,
      member_id: d.p_member_id,
      review_notes: d.p_review_notes,
      reviewed_by: auth.user.id,
      reviewed_at: timestamp,
      updated_at: timestamp,
    });
    return json(res, 200, g);
  }
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    if (
      !auth?.user.active ||
      !["administrator", "editor"].includes(auth.user.role)
    )
      return json(res, 403, { code: "42501" });
    if (careUnavailable) return json(res, 503, { code: "fixture_unavailable" });
    let body = "";
    for await (const chunk of req) body += chunk;
    const data = JSON.parse(body);
    const member = members.get(data.p_member_id);
    if (!member || member.archived_at) return json(res, 404, { code: "P0002" });
    const timestamp = new Date(Date.now() + careWrites++).toISOString();
    if (url.pathname.endsWith("care_update_preferences_guarded")) {
      const p = member.care_preferences;
      if (p.updated_at !== data.p_expected_version)
        return json(res, 409, { code: "40001" });
      for (const [key, value] of Object.entries(data.p_preferences))
        if (p[key] !== value)
          consentEvents.push({
            id: randomUUID(),
            member_id: member.id,
            preference: key,
            previous_value: p[key],
            new_value: value,
            source: "admin",
            policy_version: "v1",
            evidence_note: data.p_evidence_note,
            recorded_by: auth.user.id,
            recorded_at: timestamp,
          });
      member.care_preferences = {
        ...p,
        ...data.p_preferences,
        updated_at: timestamp,
        evidence_note: data.p_evidence_note,
        policy_version: "v1",
      };
      return json(res, 200, member.care_preferences);
    }
    if (url.pathname.endsWith("care_add_note_guarded")) {
      const existing = notes.get(data.p_request_id);
      if (existing) {
        if (
          existing.member_id === member.id &&
          existing.created_by === auth.user.id &&
          existing.body === data.p_body
        )
          return json(res, 200, existing);
        return json(res, 409, { code: "23505" });
      }
      const note = {
        id: data.p_request_id,
        member_id: member.id,
        body: data.p_body,
        created_by: auth.user.id,
        created_at: timestamp,
        updated_at: timestamp,
      };
      notes.set(note.id, note);
      return json(res, 200, note);
    }
    return json(res, 404, { code: "PGRST202" });
  }
  if (url.pathname === "/rest/v1/care_members") {
    if (!auth || !auth.user.active || !auth.user.role)
      return json(res, 403, { code: "42501", message: "No staff access" });
    if (membersUnavailable)
      return json(res, 503, {
        code: "fixture_unavailable",
        message: "Fixture unavailable",
      });
    const selected = () =>
      [...members.values()].filter(
        (row) =>
          (!url.searchParams.has("id") ||
            url.searchParams.get("id") === "eq." + row.id) &&
          (!url.searchParams.has("archived_at") ||
            (url.searchParams.get("archived_at") === "not.is.null"
              ? row.archived_at !== null
              : row.archived_at === null)) &&
          (!url.searchParams.has("updated_at") ||
            url.searchParams.get("updated_at") === "eq." + row.updated_at) &&
          (!url.searchParams.has("phone") ||
            url.searchParams.get("phone") === "eq." + row.phone) &&
          (!url.searchParams.has("email") ||
            url.searchParams.get("email") === "eq." + row.email) &&
          (!url.searchParams.has("status") ||
            url.searchParams.get("status") === "eq." + row.status),
      );
    const represent = (rows) => {
      if ((req.headers.accept || "").includes("vnd.pgrst.object")) {
        if (rows.length !== 1)
          return json(res, 406, {
            code: "PGRST116",
            details: "The result contains " + rows.length + " rows",
            message: "Cannot coerce result to a single JSON object",
          });
        return json(res, 200, rows[0]);
      }
      return json(res, 200, rows);
    };
    if (req.method === "GET") {
      let rows = selected().sort(
        (a, b) =>
          b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
      );
      const filter = url.searchParams.get("or");
      if (filter) {
        const literal =
          filter.split(".ilike.%")[1]?.split("%")[0]?.toLowerCase() || "";
        rows = rows.filter((row) =>
          [row.surname, row.other_names, row.email, row.phone].some((value) =>
            value?.toLowerCase().includes(literal),
          ),
        );
      }
      const total = rows.length,
        offset = Number(url.searchParams.get("offset") || 0),
        limit = Number(url.searchParams.get("limit") || total);
      rows = rows.slice(offset, offset + limit);
      res.setHeader(
        "Content-Range",
        `${offset}-${Math.max(offset, offset + rows.length - 1)}/${total}`,
      );
      return represent(rows);
    }
    if (auth.user.role === "viewer")
      return json(res, 403, { code: "42501", message: "Viewer cannot write" });
    let body = "";
    for await (const chunk of req) body += chunk;
    const data = JSON.parse(body || "{}");
    const id = req.method === "POST" ? data.id : selected()[0]?.id;
    if (req.method === "POST" && members.has(id))
      return json(res, 409, { code: "23505", message: "Duplicate ID" });
    if (!id) return represent([]);
    if (
      [...members.values()].some(
        (row) =>
          row.id !== id &&
          ((data.email && row.email === data.email) ||
            (data.phone && row.phone === data.phone)),
      )
    )
      return json(res, 409, { code: "23505", message: "Duplicate contact" });
    const timestamp = new Date(Date.now() + memberWrites++).toISOString();
    const current = members.get(id) || {
      id,
      created_by: auth.user.id,
      created_at: timestamp,
      archived_at: null,
      care_preferences: {
        updated_at: timestamp,
        evidence_note: null,
        policy_version: "v1",
        contact_consent: false,
        email_opt_in: false,
        sms_opt_in: false,
        celebrations_opt_in: false,
        programmes_opt_in: false,
        newsletters_opt_in: false,
      },
    };
    if (req.method === "POST")
      for (const key of [
        "contact_consent",
        "email_opt_in",
        "sms_opt_in",
        "celebrations_opt_in",
        "programmes_opt_in",
        "newsletters_opt_in",
      ])
        consentEvents.push({
          id: randomUUID(),
          member_id: id,
          preference: key,
          previous_value: null,
          new_value: false,
          source: "system",
          policy_version: "v1",
          evidence_note: null,
          recorded_by: auth.user.id,
          recorded_at: timestamp,
        });
    const row = { ...current, ...data, updated_at: timestamp };
    members.set(id, row);
    return represent([row]);
  }
  return json(res, 404, { message: "Fixture route missing" });
});
mock.listen(Number(process.env.CARE_AUTH_MOCK_PORT) || 0, "127.0.0.1");
await once(mock, "listening");
const mockOrigin = "http://127.0.0.1:" + mock.address().port;
let appPort = Number(process.env.CARE_AUTH_APP_PORT);
if (!appPort) {
  const portProbe = createServer();
  portProbe.listen(0, "127.0.0.1");
  await once(portProbe, "listening");
  appPort = portProbe.address().port;
  await new Promise((r) => portProbe.close(r));
}
const origin = "http://localhost:" + appPort;
const development = process.argv.includes("--dev");
let output = "",
  checks = 0;
const command = development ? ["dev", "--webpack"] : ["start"];
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    ...command,
    "-p",
    String(appPort),
    "-H",
    "127.0.0.1",
  ],
  {
    cwd: root,
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: mockOrigin,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture_0123456789",
      NEXT_TELEMETRY_DISABLED: "1",
      WHATSAPP_API_ENABLED:"false",
      WHATSAPP_PHONE_NUMBER_ID:"111",
      WHATSAPP_BUSINESS_ACCOUNT_ID:"222",
      WHATSAPP_APP_SECRET:"fixture-app-secret-long",
      WHATSAPP_VERIFY_TOKEN:"fixture-verify-token-long",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_hco_fixture_0123456789",
      VBC_GUEST_BRIDGE_ENABLED: process.argv.includes("--bridge-disabled")
        ? "false"
        : "true",
      VBC_WORDPRESS_BRIDGE_SECRET: bridgeSecret,
      VBC_MEMBER_CARE_GATEWAY_ENABLED: process.argv.includes(
        "--gateway-disabled",
      )
        ? "false"
        : "true",
      VBC_MEMBER_CARE_GATEWAY_TOKEN: gatewayToken,
      SUPABASE_SECRET_KEY: "sb_secret_fixture_0123456789",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
child.stdout.on("data", (x) => {
  output = (output + x).slice(-12000);
});
child.stderr.on("data", (x) => {
  output = (output + x).slice(-12000);
});
const jar = new Map();
function cookiesFrom(response) {
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(";")[0],
      at = pair.indexOf("=");
    const name = pair.slice(0, at),
      value = pair.slice(at + 1);
    if (!value || /max-age=0/i.test(cookie)) jar.delete(name);
    else jar.set(name, value);
  }
}
async function request(route, options = {}) {
  const response = await fetch(origin + route, {
    redirect: "manual",
    signal: AbortSignal.timeout(45000),
    ...options,
    headers: {
      Cookie: [...jar].map(([k, v]) => k + "=" + v).join("; "),
      ...options.headers,
    },
  });
  cookiesFrom(response);
  return response;
}
async function login(
  email = "admin@example.test",
  password = "Fixture-password-123!",
  next = "/members",
) {
  return request("/api/auth/login", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, next }),
  });
}
function check(value, label) {
  assert(value, label);
  checks++;
  console.log("PASS " + label);
}

const { chromium } = await import("playwright");

const fs = await import("node:fs");
const browser = await chromium.launch({
  ...(process.env.HCO_CHROMIUM_PATH
    ? {
        executablePath: process.env.HCO_CHROMIUM_PATH,
        args: ["--no-sandbox", "--disable-dev-shm-usage"],
      }
    : {}),
  headless: true,
});
try {
  for (let i = 0; i < 90; i++) {
    try {
      await fetch(origin + "/home-cell/login", {
        signal: AbortSignal.timeout(3000),
      });
      break;
    } catch {
      if (child.exitCode !== null || i === 89)
        throw Error("Fixture server failed: " + output);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  await page.route("**/api/home-cell/login", async (route) =>
    route.continue({
      headers: {
        ...route.request().headers(),
        origin: "http://localhost:" + appPort,
      },
    }),
  );
  // Opt-in visual QA; never uses live church data.
  const qaDir = process.env.VBC_QA_DIR;
  const qaStage = process.env.VBC_QA_STAGE || "A";
  const shot = async (name, sizes = [[390,844],[834,1112],[1440,900]]) => {
    if (!qaDir || qaStage !== (name.startsWith("01-") ? "B" : name.includes("-cfc-") ? "C" : "A")) return;
    fs.mkdirSync(qaDir, { recursive: true });
    const size = page.viewportSize();
    const dark = await page.locator(".lx-app.lx-dark").count();
    const savedTheme = await page.evaluate(() => localStorage.getItem("vbc-care-theme"));
    for (const theme of ["light", "dark"]) {
      const toggle = page.getByRole("button", { name: "Switch to " + theme + " mode" });
      if (await toggle.count()) await toggle.first().click();
      else if (await page.locator(".lx-app").count()) await page.locator(".lx-app").evaluate((e,d)=>e.classList.toggle("lx-dark",d),theme==="dark");
      else await page.locator(".cx-app").evaluate((e,d)=>e.classList.toggle("cx-dark",d),theme==="dark");
      for (const [width,height] of sizes) {
        await page.setViewportSize({width,height});
        await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
        const metrics = await page.evaluate(() => {
          const visible = (e) => !!e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
          const size = (e) => parseFloat(getComputedStyle(e).fontSize);
          return {
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
            tiny: [...document.querySelectorAll(".lx-app *, .cx-app *")].filter(e => visible(e) && !e.closest("svg,.lx-sr,[aria-hidden=true]") && [...e.childNodes].some(n => n.nodeType===3 && n.textContent.trim()) && size(e)<12).map(e=>e.textContent.trim()),
            short: [...document.querySelectorAll(".lx-app button,.lx-app a,.lx-app summary,.cx-app button,.cx-app a")].filter(e=>visible(e) && e.getBoundingClientRect().height<47.5).map(e=>e.textContent.trim()),
            stickyBottom: Math.round(document.querySelector(".lx-stick")?.getBoundingClientRect().bottom ?? innerHeight),
          };
        });
        fs.appendFileSync(qaDir+"/metrics.jsonl", JSON.stringify({name,theme,width,height,...metrics})+"\n");
        await page.screenshot({path: qaDir+"/"+name+"-"+theme+"-"+width+".png",animations:"disabled"});
      }
    }
    const resetTheme = page.getByRole("button", { name: "Switch to " + (dark ? "dark" : "light") + " mode" });
    if (await resetTheme.count()) await resetTheme.first().click();
    else await page.locator(".lx-app").evaluate((e,d)=>e.classList.toggle("lx-dark",d),!!dark);
    await page.evaluate(value => value === null ? localStorage.removeItem("vbc-care-theme") : localStorage.setItem("vbc-care-theme",value), savedTheme);
    await page.setViewportSize(size);
    await page.evaluate(() => window.scrollTo(0,0));
  };
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.emulateMedia({colorScheme:"dark"});
  await page.goto(origin + "/home-cell/login");
  assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
  await page.locator(".pin-theme").click();
  await page.locator(".lx-dark").waitFor();
  const second = await context.newPage();
  await second.setViewportSize({width:320,height:740});
  for (const path of ["/cfc-login","/friend-login","/member","/home-cell/forgot-pin"]) {
    await second.goto(origin + path);
    await second.getByRole("button",{name:"Switch to light mode"}).waitFor({timeout:5000});
    assert.equal(await second.locator("html").getAttribute("data-theme"),"dark",path);
  }
  await second.reload();
  await second.getByRole("button",{name:"Switch to light mode"}).click();
  await page.locator(".pin-theme[aria-label='Switch to dark mode']").waitFor({timeout:5000});
  await second.close();
  await page.reload();
  assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
  await page.emulateMedia({colorScheme:"light"});
  console.log("PASS light default on dark device, shared preference across login, portal, recovery, reload and tabs");
  if (process.env.HCO_SCREENSHOT_DIR) {
    fs.mkdirSync(process.env.HCO_SCREENSHOT_DIR, { recursive: true });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.screenshot({
        path: process.env.HCO_SCREENSHOT_DIR + "/login-" + width + ".png",
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  assert(await page.locator("#hcl-email").isVisible());
  assert(await page.locator("#hcl-password").isVisible());
  await page.getByRole("button", { name: /Church Admin \/ Coordinator/ }).click();
  assert.equal(await page.locator("#hcl-password").getAttribute("maxlength"), "1024");
  await page.getByRole("button", { name: /Cell \/ Area Leader/ }).click();
  assert.equal(await page.locator("#hcl-password").getAttribute("maxlength"), "4");
  console.log("PASS Home Cell explicit PIN and staff-password login choices");

  for (const [path, endpoint, name] of [
    ["/home-cell/login", "/api/home-cell/login", "home-cell"],
    ["/cfc-login", "/api/cfc/login", "cfc"],
    ["/friend-login", "/api/journey/friend-login", "friend"],
  ]) {
    await page.goto(origin + path);
    const pin = page.getByLabel("4-digit PIN", { exact: true });
    const identifier = page.locator("#hcl-email");
    assert.equal(await identifier.getAttribute("inputmode"), "email");
    await identifier.fill("member+test@example.test");
    assert.equal(await identifier.inputValue(), "member+test@example.test");
    await identifier.fill("08035550161");
    await pin.fill("0481");
    await page.getByLabel("Keep me signed in on this device").check();
    await page.getByRole("button", { name: "Show PIN" }).click();
    assert.equal(await pin.getAttribute("type"), "text");
    await shot("01-login-" + name, [[390,844]]);
    await page.getByRole("button", { name: "Hide PIN" }).click();
    const reject = (route) => route.fulfill({ status:401, json:{message:"PIN not accepted."} });
    await page.route("**" + endpoint, reject);
    const sent = page.waitForRequest(req => new URL(req.url()).pathname === endpoint && req.method() === "POST");
    await page.getByRole("button", {name:"Sign in", exact:true}).click();
    assert.deepEqual((await sent).postDataJSON(), { identifier:"08035550161", pin:"0481", remember:true });
    await page.getByRole("alert").filter({hasText:"PIN not accepted."}).waitFor();
    assert.equal(await pin.inputValue(), "0481");
    assert(await page.getByLabel("Keep me signed in on this device").isChecked());
    await page.unroute("**" + endpoint, reject);
  }
  console.log("PASS shared PIN sign-in across three roles retains PIN and remember choice after 401");
  async function checkMode(root) {
    const container=page.locator(root).first();
    const control=page.getByRole("button",{name:/Switch to (light|dark) mode/}).first();
    await control.waitFor();
    const current=()=>container.evaluate(e=>e.dataset.hcoTheme || (e.classList.contains("cx-dark") || e.classList.contains("lx-dark") ? "dark" : "light"));
    const saved=await page.evaluate(()=>localStorage.getItem("vbc-care-theme"));
    const initial=await current();
    await control.click();
    assert.notEqual(await current(),initial,root+" changes mode");
    await control.click();
    assert.equal(await current(),initial,root+" restores mode");
    await page.evaluate(value => value === null ? localStorage.removeItem("vbc-care-theme") : localStorage.setItem("vbc-care-theme",value), saved);
  }
  // Intercept both password flows. No email or account change should leave this fixture.
  await page.setViewportSize({ width: 369, height: 740 });
  const ok = route => route.fulfill({ json:{message:"Fixture only"} });
  await page.route("**/api/home-cell/pin/*", ok);
  await page.goto(origin + "/home-cell/forgot-pin");
  const reset = page.locator(".pin-form");
  await reset.locator("input").fill("test+reset@example.test");
  await checkMode(".pin-login");
  await reset.locator('[type="submit"]').click();
  await reset.locator('[autocomplete="one-time-code"]').fill("019283");
  const replacements = reset.locator('[autocomplete="new-password"]');
  await replacements.first().fill("0385");
  await replacements.last().fill("0386");
  assert(await reset.locator('[type="submit"]').isDisabled());
  await replacements.last().fill("0385");
  const submitted = page.waitForRequest("**/api/home-cell/pin/reset");
  await reset.locator('[type="submit"]').click();
  assert.deepEqual((await submitted).postDataJSON(), {identifier:"test+reset@example.test", code:"019283", next:"0385"});
  await page.unroute("**/api/home-cell/pin/*", ok);
  await page.route("**/api/home-cell/activate", ok);
  await page.goto(origin + "/home-cell/activate?temporary=1");
  const passwordForm = page.locator(".hco-activation form");
  await passwordForm.locator('[name="password"]').fill("Fixture-Word-9!");
  await passwordForm.locator('[name="confirm"]').fill("Fixture-Word-8!");
  await checkMode(".hco-activation");
  await passwordForm.getByRole("button", { name: "Save password" }).click();
  await page.getByText("The passwords do not match.").waitFor();
  await passwordForm.locator('[name="confirm"]').fill("Fixture-Word-9!");
  assert(await passwordForm.evaluate(el => el.checkValidity()));
  await page.unroute("**/api/home-cell/activate", ok);
  await page.setViewportSize({ width: 1440, height: 1000 });
  console.log("PASS Home Cell recovery email, code, PIN and activation passwords on mobile");
  const authResponse = await login();
  assert.equal(authResponse.status, 200);
  await context.addCookies(
    [...jar].map(([name, value]) => ({
      name,
      value,
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    })),
  );
  if (qaDir && qaStage === "C") {
    // v4.25 Foundational Class phone design (board "Foundational Class · phone").
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "/cfc");
    const nextClass = page.getByRole("button",{name:"Take attendance"});
    await nextClass.waitFor();
    assert.ok(await page.getByText("Needs a make-up class").count(), "CFC home lists make-up classes");
    await shot("19-cfc-home",[[390,844]]);
    await nextClass.click();
    await page.getByRole("button",{name:"Everyone came"}).click();
    await page.getByRole("group",{name:"Attendance for Folake Adeyemi"}).getByRole("button",{name:"Absent"}).click();
    assert.ok(await page.getByRole("button",{name:/Save attendance · 3 came/}).count(), "Save shows how many came");
    await shot("20-cfc-attendance",[[390,844]]);
    await page.getByRole("button",{name:"Classes",exact:true}).first().click();
    await page.locator(".kx-task").filter({hasText:"Needs a make-up class"}).click();
    await page.locator(".kx-prow").filter({hasText:"Samuel Bankole"}).click();
    await page.getByText("6 of 7 classes done").waitFor();
    await shot("21-cfc-person",[[390,844]]);
    if (process.env.CFC_SHOTS) {
      const dir = process.env.CFC_SHOTS; fs.mkdirSync(dir, { recursive: true });
      const snap = async (n) => { for (const mode of ["light","dark"]) { const t = page.getByRole("button", { name: "Switch to " + mode + " mode" }); if (await t.count()) await t.first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(600); await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({path:dir+"/"+n+"-"+mode+".png",fullPage:true}); } };
      await snap("person");
      const dock = page.locator('nav[aria-label="CFC dashboard"]');
      for (const [k, n] of [["Classes","classes"],["People","people"],["Plan","plan"]]) { await dock.getByRole("button",{name:k,exact:true}).click(); await page.waitForTimeout(400); await snap(n); }
      await dock.getByRole("button",{name:/quick actions/i}).click(); await page.waitForTimeout(400); await snap("actions"); await page.keyboard.press("Escape");
      await dock.getByRole("button",{name:"Menu",exact:true}).click(); await page.waitForTimeout(400); await snap("menu");
      await page.locator("dialog[open]").getByRole("button",{name:"Waiting list"}).click(); await page.waitForTimeout(400); await snap("waiting");
      await dock.getByRole("button",{name:"Menu",exact:true}).click(); await page.locator("dialog[open]").getByRole("button",{name:"Baptism & certificates"}).click(); await page.waitForTimeout(400); await snap("baptism");
      await page.goto(origin + "/cfc-login"); await page.waitForTimeout(800); await snap("login");
      await page.goto(origin + "/access?switch=1&from=cfc"); await page.waitForTimeout(800); await snap("chooser");
    }
  }
  {
    const work = await context.newPage();
    const person="11111111-1111-4111-8111-111111111111";
    const responses={
      home:{today:"2026-12-26",care:true,admin:true,office:true,coordinator:true,counts:{visitors:1,converts:1},tasks:[{label:"LongTestName".repeat(5),person,lane:"visitors",due:"2026-12-20"}],total:1,overdue:1,guestQueue:0},
      imports:{available:true,imported:7,total:1,rows:[{n:2,label:"Demo",reason:["Possible workbook match"],related:[3]}]},
      person:{name:"Test profile",cases:[],timeline:[]},metrics:{"Attendance":[2,4]}
    };
    let attempts=[];
    await work.route("**/api/work/actions",route=>{
      const b=route.request().postDataJSON()
      if(b.op==="board")return route.fulfill({json:{enabled:true,strong:true,admin:true,open:1,work:[],requests:[{id:person,received:"2026-12-27",channel:"membership form",body:{name:"Test Intake",contact:"fixture@example.org"}}],placements:[],escalations:[]}})
      if(b.op==="search")return route.fulfill({json:[{name:"Fixture Choice",id:person}]})
      if(b.op==="review")return route.fulfill(b.person===person&&b.ref===person&&b.value==="Matched existing member"?{json:{ok:true}}:{status:400,json:{message:"Missing match"}})
      if(b.op==="rows")return route.fulfill({json:[{n:32,name:"Test Name",reason:["Check contact"],related:[]}]})
      if(b.op==="resolve"){attempts.push(b.request);return route.fulfill(attempts.length===1?{status:503,json:{message:"Retry test"}}:{json:{ok:true}})}
      return route.fulfill({status:400,json:{message:"Unexpected action"}})
    });
    await work.route("**/api/work",route=>route.fulfill({json:responses[route.request().postDataJSON().action]}));
    for (const width of [320,390]) {
      await work.setViewportSize({width,height:760});
      await work.goto(origin+"/today");
      await work.getByText("Care tasks",{exact:true}).waitFor({timeout:8000});
      for(const mode of ["light","dark"]){
        if(await work.evaluate(()=>document.documentElement.dataset.theme)!==mode)
          await work.locator("header button").click();
        assert(await work.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert(await work.getByRole("button",{name:"Open quick actions"}).isVisible());
        assert.notEqual(await work.locator(".care-dock-pill").evaluate(el=>getComputedStyle(el).backgroundColor),"rgba(0, 0, 0, 0)");
        if(process.env.VBC_WORK_SHOTS)await work.screenshot({path:process.env.VBC_WORK_SHOTS+"/"+width+mode+".png"});
      }
      await work.getByRole("button",{name:"Open quick actions"}).click();
      await work.getByRole("button",{name:"Import review"}).click();
      await work.getByText("Possible workbook match").waitFor({timeout:8000});
      assert(await work.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await work.goto(origin+"/today?view=actions&filter=rows");
    await work.getByText("Row 32 · Test Name").click({timeout:7000})
    await work.getByLabel("Decision",{exact:false}).first().selectOption({label:"Not a member"})
    await work.getByLabel("Reason / verification reference").fill("Checked with office")
    const save=work.getByRole("button",{name:"Confirm review"})
    await save.click()
    await work.getByText("Retry test",{exact:false}).first().waitFor({timeout:5000})
    await save.click()
    await work.getByText("Saved. Your list has been updated.").first().waitFor({timeout:5000})
    assert.ok(attempts[0]&&attempts[0]===attempts[1])
    console.log("PASS retry a review with the same receipt")
    await work.getByRole("button",{name:"Requests · 1"}).click()
    await work.getByText("membership form · 2026-12-27 · Test Intake").click({timeout:5000})
    await work.getByLabel("Find an existing member").fill("Fixture")
    await work.getByRole("button",{name:/Fixture Choice/}).click()
    await work.getByLabel("Office action").selectOption({label:"Matched existing member"})
    await work.getByLabel("Reason / verification reference").fill("Verified in register")
    await work.getByRole("button",{name:"Close request"}).click()
    await work.getByText("Saved. Your list has been updated.").first().waitFor({timeout:5000})
    assert(await work.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    console.log("PASS membership intake receipt linked to register")
    await work.close();
    console.log("PASS My work today and private review navigation at 320 and 390 in both themes");
  }
  const { officeOverview }=await import("./office-overview.mjs");
  await officeOverview(context,origin,browser);
  assert(!users.has("failed@example.test"));
  assert.equal(users.get("viewer@example.test").role,"viewer");
  users.delete("newadmin@example.test");
  const {reviewBrowser}=await import("./reconciliation-browser.mjs");
  await reviewBrowser(context,origin);
  await runJourneyBrowser(page,origin);
  { const st = await runCareV417Browser(page,origin); await finishCareV417Browser(page,origin,st); }
  await runWhatsAppBrowser(page,origin);
  await runFriendModeBrowser(page,origin);
  await runGreetingsBrowser(page,origin);
  await runV41Browser(page,origin);
  await page.goto(origin + "/home-cell?full=1");
  const uid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const area = { id: uid(10), name: "Total Garden/Mokola" };
  const cell = {
    id: uid(11),
    area_id: area.id,
    name: "Mokola Central",
    address: "Fixture address",
    meeting_day: 0,
    meeting_start: "18:00",
    meeting_end: "19:00",
  };
  const person = {
    id: uid(12),
    other_names: "Test",
    surname: "Member",
    phone: "+2348012345678",
    email: "fixture@example.test",
    status: "member",
  };
  const fixture = {
    email: "admin@example.test",
    churchAdmin: true,
    manager: true,
    assignments: [],
    scope: "all",
    areas: [area],
    cells: [cell],
    memberships: [
      {
        id: uid(13),
        cell_id: cell.id,
        member_id: person.id,
        care_members: person,
      },
    ],
    meetings: [
      {
        id: uid(14),
        cell_id: cell.id,
        meeting_date: "2026-10-18",
        starts_at: "18:00",
        ends_at: "19:00",
        notes: "Test fellowship notes",
        status: "draft",
        version: 1,
        submitted_at: null,
      },
    ],
    attendance: [
      {
        id: uid(15),
        meeting_id: uid(14),
        member_id: person.id,
        visitor_name: null,
        status: "present",
      },
    ],
    finances: [
      {
        id: uid(16),
        meeting_id: uid(14),
        kind: "offering",
        amount: 1500,
        description: "Test offering",
        created_at: "2026-10-18",
      },
    ],
    visits: [],
    corrections: [],
    announcements: [],
    from: "2026-10-01",
    to: "2026-10-22",
  };
  await page.route("**/api/home-cell/workspace?*", (route) =>
    route.fulfill({ json: fixture }),
  );
  const sections = [
    "overview",
    "areas",
    "cells",
    "members",
    "attendance",
    "finances",
    "visitors",
    "reports",
    "communications",
    "leaders",
    "settings",
  ];
  if (process.env.HCO_SCREENSHOT_DIR)
    fs.mkdirSync(process.env.HCO_SCREENSHOT_DIR, { recursive: true });
  await page.evaluate(()=>localStorage.setItem("vbc-care-theme","dark"));
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const section of process.env.HCO_LEADERS_ONLY ? [] : sections) {
      await page.goto(
        origin +
          (section === "overview" ? "/home-cell?full=1" : "/home-cell/" + section + "?full=1"),
      );
      await page
        .getByRole("status")
        .filter({ hasText: "Loading your workspace" })
        .waitFor({ state: "hidden", timeout: 30000 })
        .catch(() => {});
      await page.waitForTimeout(400);
      const heading = await page.locator(".hc-hero h1").textContent();
      assert(heading, section + " has heading");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      );
      assert(!overflow, section + " overflows at " + width);
      if (width === 390)
        assert(
          await page.locator(".hc-mobile-nav").isVisible(),
          "mobile nav visible",
        );
      if (
        process.env.HCO_SCREENSHOT_DIR &&
        ["overview", "visitors", "leaders"].includes(section)
      )
        await page.screenshot({
          path:
            process.env.HCO_SCREENSHOT_DIR +
            "/" +
            section +
            "-" +
            width +
            ".png",
          fullPage: true,
        });
      if (section === "overview") {
        assert.equal(
          await page
            .locator(".hc-app")
            .evaluate((e) => getComputedStyle(e).backgroundColor),
          "rgb(0, 9, 86)",
          "Reference canvas colour",
        );
        {
          // v4.6 uses faint lavender overlays on navy; require a dark navy card,
          // not one exact value.
          const panel = await page
            .locator(".hc-panel")
            .first()
            .evaluate((e) => getComputedStyle(e).backgroundColor);
          const [r, g, b] = (panel.match(/\d+(\.\d+)?/g) || []).map(Number);
          assert(r < 60 && g < 60 && b > r && b >= 60, "Dark navy card colour: " + panel);
        }
        assert.equal(
          await page
            .locator(".hc-sidebar nav a.active")
            .evaluate((e) => getComputedStyle(e).backgroundColor),
          "rgb(229, 27, 37)",
          "Reference active navigation colour",
        );
      }
      console.log("PASS browser", section, width);
    }
  }
  assert.deepEqual(errors, []);
  console.log("PASS no browser runtime exceptions");
  await page.evaluate(()=>localStorage.setItem("vbc-care-theme","light"));
  for (const role of ["coordinator", "area_leader", "cell_leader"]) {
    fixture.churchAdmin = false;
    fixture.manager = role !== "cell_leader";
    fixture.assignments = [
      {
        id: uid(88),
        role,
        area_id: role === "cell_leader" ? null : area.id,
        cell_id: role === "cell_leader" ? cell.id : null,
      },
    ];
    await page.goto(origin + "/home-cell?full=1");
    await page.waitForTimeout(700);
    assert(
      (await page.locator(".hc-hero").textContent()).includes(
        role === "coordinator"
          ? "Coordinator"
          : role === "area_leader"
            ? "Area Leader"
            : "Cell Leader",
      ),
    );
    console.log("PASS role presentation", role);
    if (role === "cell_leader") {
      // v4.7 single-cell leader: This week, one-tap attendance, phone cards.
      await page.getByText("THIS WEEK\u2019S MEETING").waitFor();
      assert.equal(await page.locator(".hcw-steps li").count(), 5, "Five weekly steps");
      assert.equal(
        await page.locator(".hc-filters select").count(),
        0,
        "Single-cell leaders have no Area / Home cell pickers",
      );
      assert(
        (await page.locator(".hc-hero h1").textContent()).trim().toLowerCase() === "this week",
      );
      await page.goto(origin + "/home-cell/attendance?full=1");
      await page.locator(".hc-pla").first().waitFor();
      assert(await page.getByRole("radio", { name: "Present" }).first().isChecked());
      // Keep targets clear of the fixed bottom navigation before tapping.
      const centre = (locator) =>
        locator.evaluate((e) => e.closest("label, button").scrollIntoView({ block: "center" }));
      const absent = page.getByRole("radio", { name: "Absent" }).first();
      await centre(absent);
      await absent.check({ force: true });
      await page.getByText("0 present · 1 absent").waitFor();
      const markAll = page.getByRole("button", { name: "Mark all present", exact: true });
      await centre(markAll);
      await markAll.click();
      await page.getByText("1 present · 0 absent").waitFor();
      assert(await page.getByRole("radio", { name: "Present" }).first().isChecked());
      await page.goto(origin + "/home-cell/members?full=1");
      const card = page.locator(".hc-member-cards li").filter({ hasText: "Test Member" });
      await card.getByText(/Last came 18\/10\/2026/).waitFor();
      assert(await card.isVisible(), "Member cards on phones");
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        "My cell fits a phone",
      );
      console.log("PASS cell leader: This week, one-tap attendance with counts, member cards with last attended");
      assert.equal(await page.locator(".hc-workspace-select").count(), 0, "No assignment picker for one cell");
      assert(!(await page.getByRole("button", { name: "Import CSV" }).isVisible()), "Member tools are tucked away");
      await page.locator(".hc-leader-more > summary").click();
      await page.getByRole("button", { name: "Import CSV" }).waitFor();
      await page.goto(origin + "/home-cell/reports?full=1");
      await page.waitForTimeout(800);
      assert.equal(await page.getByText("Report access denied").count(), 0, "No audit error for leaders");
      assert.equal(
        await page.getByRole("heading", { name: "Cells Without a Started Meeting" }).count(),
        0,
        "Coordinator-only panel hidden",
      );
      console.log("PASS cell leader: one-cell header, member tools behind one button, no Coordinator panels or audit errors");
    }
  }
  // ---------------- v4.12 simple leader app ----------------
  {
    const lagos = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d);
    const shift = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const today = lagos(new Date());
    let sunday = today; while (new Date(sunday + "T12:00:00Z").getUTCDay() !== 0) sunday = shift(sunday, -1);
    const me = "11111111-1111-4111-8111-111111111111";
    const people = [1, 2, 3].map((n) => ({ id: uid(700 + n), other_names: ["Ada", "Bayo", "Chika"][n - 1], surname: "Fixture", phone: "+23480155501" + (10 + n), email: null, status: "member" }));
    const cellB = { ...cell, id: uid(720), name: "Bodija North" };
    const writes = [];
    let lf;
    const reset = (roles, extra = {}) => {
      leaderRoles = roles.map((r, i) => ({ id: uid(760 + i), active: true, area_id: null, cell_id: null, ...r }));
      lf = {
        userId: me, email: "leader@example.test", churchAdmin: false, manager: roles.some((r) => r.role !== "cell_leader"),
        assignments: leaderRoles, scope: "", areas: [area], cells: [cell, cellB],
        memberships: [...people.map((p, i) => ({ id: uid(730 + i), cell_id: cell.id, member_id: p.id, care_members: p })),
          { id: uid(739), cell_id: cellB.id, member_id: uid(799), care_members: { id: uid(799), other_names: "Dele", surname: "Other", phone: null, email: null, status: "member" } }],
        meetings: [], attendance: [], finances: [], visits: [], corrections: [], announcements: [],
        approvable: [], reviewable: [],
        roles: [
          { user_id: uid(790), role: "coordinator", area_id: area.id, cell_id: null, name: "Olumide Coordinator", phone: "+2348035550000" },
          { user_id: uid(791), role: "cell_leader", area_id: null, cell_id: cellB.id, name: "Grace Ojo", phone: "+2348035550001" },
          ...(roles.some((r) => r.role === "cell_leader") ? [{ user_id: me, role: "cell_leader", area_id: null, cell_id: cell.id, name: "Tunde Leader", phone: "" }] : []),
        ],
        from: shift(today, -63), to: shift(today, 8), ...extra,
      };
    };
    let seq = 0;
    const meetingFor = (id) => lf.meetings.find((m) => m.id === id);
    await page.unroute("**/api/home-cell/workspace?*");
    await page.route("**/api/home-cell/workspace**", async (route) => {
      const req = route.request();
      if (req.method() === "GET") return route.fulfill({ json: lf });
      const b = JSON.parse(req.postData() || "{}");
      writes.push(b);
      let result = null;
      if (b.action === "meeting") {
        result = { id: uid(800 + ++seq), cell_id: b.cell_id, meeting_date: b.meeting_date, starts_at: "18:00", ends_at: "19:00", notes: null, status: "draft", version: 1, submitted_at: null };
        lf.meetings.push(result);
      } else if (b.action === "no_meeting") {
        result = { id: uid(800 + ++seq), cell_id: b.cell_id, meeting_date: b.meeting_date, starts_at: "18:00", ends_at: "19:00", notes: null, status: "no_meeting", version: 1, submitted_at: new Date().toISOString(), submitted_by: me };
        lf.meetings.push(result);
      } else {
        const m = meetingFor(b.meeting_id);
        if (b.version !== undefined && m && b.version !== m.version) return route.fulfill({ status: 409, json: { message: "HCO_STALE_REPORT_REFRESH_FIRST" } });
        if (b.action === "attendance") {
          lf.attendance = lf.attendance.filter((a) => a.meeting_id !== m.id).concat(b.rows.map((r, i) => ({ id: uid(900 + seq * 10 + i), meeting_id: m.id, member_id: r.member_id || null, visitor_name: r.visit_id ? "visit:" + r.visit_id : null, status: r.status })));
          m.notes = b.notes; m.version++;
        } else if (b.action === "finance") {
          lf.finances.push({ id: uid(950 + ++seq), meeting_id: m.id, kind: b.kind, amount: b.amount, description: b.description, created_at: today, voided_at: null, void_reason: null });
          m.version++;
        } else if (b.action === "visitor") {
          lf.visits.push({ id: uid(980 + ++seq), cell_id: b.cell_id, meeting_id: b.meeting_id, member_id: null, guest_submission_id: b.guest_submission_id || null, visited_at: today, followup_status: "pending", notes: null, care_members: null, care_guest_submissions: { id: "g1", other_names: "Temitope", surname: "Akande", phone: "+2348035550161", email: null, status: "guest" } });
        } else if (b.action === "submit") { m.status = "submitted"; m.version++; }
        else if (b.action === "approve") { m.status = "approved"; m.version++; lf.approvable = []; lf.reviewable = []; }
        else if (b.action === "correction") { m.status = "correction_requested"; m.version++; lf.corrections.push({ id: "c1", meeting_id: m.id, reason: b.reason, status: "open", requested_at: new Date().toISOString() }); lf.approvable = []; lf.reviewable = []; }
        result = m;
      }
      return route.fulfill({ json: { ok: true, result } });
    });
    await page.route("**/api/home-cell/people?*", (route) =>
      route.fulfill({ json: { members: [], guests: [{ id: "g1", other_names: "Temitope", surname: "Akande", phone: "+2348035550161", email: null }] } }));
    await page.setViewportSize({ width: 390, height: 844 });
    const noOverflow = async (label) => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), label + " fits a phone");

    // An imported role can have the whole login address in its name field.
    const checkGreeting = async (selector) => {
      const heading = page.locator(selector).first();
      await heading.waitFor();
      assert.match(await heading.innerText(), /Longunbrokenprofilename/);
      assert(!/[@]/.test(await heading.innerText()));
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({width,height:844});
        await page.evaluate(() => document.fonts.ready);
        await noOverflow("Greeting " + width);
        assert(await heading.evaluate(h => {
          const button = document.querySelector(".lx-theme,.cx-topbar .cx-iconbtn,.hcx-home .op-hello .op-round");
          return h.scrollWidth <= h.clientWidth + 1 &&
            (!button || !button.offsetWidth || h.getBoundingClientRect().right <= button.getBoundingClientRect().left + 1);
        }), "Name fits beside theme controls");
      }
    };
    const emailName = "longunbrokenprofilename@example.test";
    reset([{role:"cell_leader",cell_id:cell.id}]);
    lf.roles.find(r=>r.user_id===me).name=emailName;
    await page.goto(origin+"/home-cell");
    await checkGreeting(".lx-hello-h");
    console.log("PASS Leader greeting: role email hides domain and fits narrow phones");

    // Long names and a two-digit unmarked count used to push the toolbar off the phone.
    reset([{ role: "cell_leader", cell_id: cell.id }]);
    for (let i=0; i<21; i++) {
      const id = uid(10100+i);
      lf.memberships.push({id: uid(10200+i), cell_id:cell.id, member_id:id,
        care_members:{...people[0],id,other_names:i===0?"Averylongunbrokenfirstnamefortesting":"Member "+i, surname:"Example"}});
    }
    await page.goto(origin+"/home-cell");
    await page.getByRole("button", { name: /^Attendance/ }).click();
    await page.locator(".lx-count").filter({hasText:"24 not marked"}).waitFor();
    for (const width of [320,360,390,430]) {
      await page.setViewportSize({width,height:780});
      await page.evaluate(()=>document.fonts.ready);
      await noOverflow("Attendance "+width);
      assert(await page.locator(".lx-attbar, .lx-count, .lx-an, .lx-seg, .lx-seg button").evaluateAll(els=>els.every(el=>{
        const r=el.getBoundingClientRect();
        return r.left>=0 && r.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1;
      })), "Attendance totals, names and both options stay inside the phone at "+width);
    }
    await shot("attendance-unmarked", [[360,780]]);
    await page.getByRole("button",{name:"Everyone came"}).click();
    await page.getByRole("radio",{name:"Absent"}).first().click();
    assert.match(await page.locator(".lx-count").textContent(), /23 came · 1 absent/);
    console.log("PASS Mobile attendance with 24 people, long names and live totals");

    // ---- Cell Leader: any order, visitor reuse, send ----
    reset([{ role: "cell_leader", cell_id: cell.id }]);
    await page.goto(origin + "/home-cell");
    await page.locator(".lx-hello-h").first().waitFor();
    assert(await page.getByRole("button", { name: /Send to Area Leader|Check and send/ }).isDisabled(), "Send waits for attendance");
    await noOverflow("This week");
    await shot("02-cl-week");
    await page.getByRole("button", { name: /^Offering/ }).click();
    await page.getByLabel("Amount in naira").fill("4500");
    await shot("06-cl-offering");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: /^Offering.*₦4,500/ }).waitFor();
    await page.getByRole("button", { name: /^Attendance/ }).click();
    await page.getByRole("button", { name: "Everyone came" }).click();
    await page.getByRole("radiogroup", { name: "Chika Fixture" }).getByRole("radio", { name: "Absent" }).click();
    await page.getByText("2 came · 1 absent", { exact: false }).waitFor().catch(() => {});
    await shot("03-cl-attendance");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: /^Attendance.*2 came · 1 absent/ }).waitFor();
    await page.getByRole("button", { name: /^Visitors/ }).click();
    await shot("04-cl-visitors");
    await page.getByRole("button", { name: /Yes, add a visitor/ }).click();
    await page.getByLabel("First name").fill("Temitope");
    await page.getByLabel("Surname").fill("Akande");
    await page.getByLabel("Phone number").fill("0803 555 0161");
    await page.getByLabel("Surname").click();
    await page.getByText("Already in our records:").waitFor();
    await shot("05-cl-visitor-form");
    await page.getByRole("button", { name: "Use this person" }).click();
    await page.getByText("Added so far:").waitFor();
    await page.getByRole("button", { name: /No visitors this time/ }).click();
    await page.getByRole("button", { name: /^Visitors.*Temitope Akande/ }).waitFor();
    await page.getByRole("button", { name: /Send to Area Leader|Check and send/ }).click();
    await page.getByText("₦4,500").first().waitFor();
    await shot("08-cl-send");
    await page.getByRole("button", { name: /Send for approval/ }).click();
    await page.getByRole("heading", { name: "SENT. THANK YOU!" }).waitFor();
    await checkMode(".lx-app");
    await shot("10-cl-sent");
    const order = writes.map((w) => w.action);
    assert.deepEqual(order.slice(0, 2), ["meeting", "finance"], "First item opened creates this week's meeting: " + order);
    assert(order.includes("attendance") && order.includes("visitor") && order.at(-1) === "submit", "Saved in any order, then sent: " + order);
    assert.equal(writes.find((w) => w.action === "meeting").meeting_date, sunday, "Meeting dated to the cell's last meeting day");
    assert.equal(writes.find((w) => w.action === "visitor").guest_submission_id, "g1", "Existing record reused, no duplicate");
    console.log("PASS leader app: Cell Leader fills items in any order, reuses a known visitor, checks and sends");

    // v4.22: a report saved with no network waits on the phone and sends itself once, later.
    reset([{ role: "cell_leader", cell_id: cell.id }]);
    writes.length = 0;
    let offline = true;
    const dropPosts = async (route) => (offline && route.request().method() === "POST" ? route.abort("internetdisconnected") : route.fallback());
    await page.route("**/api/home-cell/workspace", dropPosts);
    await page.goto(origin + "/home-cell");
    await page.locator(".lx-hello-h").first().waitFor();
    await page.getByRole("button", { name: /^Offering/ }).click();
    await page.getByLabel("Amount in naira").fill("1200");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("1 report waiting to send").waitFor();
    await page.getByText(/Saved on this phone/).first().waitFor();
    assert.equal(writes.filter((w) => w.action === "finance").length, 0, "Nothing reached the server while offline");
    await shot("10b-cl-waiting-to-send");
    offline = false;
    await page.evaluate(() => dispatchEvent(new Event("online")));
    await page.getByText("1 report waiting to send").waitFor({ state: "detached" });
    assert.equal(writes.filter((w) => w.action === "finance" && w.amount === 1200).length, 1, "Queued money sent exactly once");
    await page.unroute("**/api/home-cell/workspace", dropPosts);
    console.log("PASS leader app: a report saved without network waits on the phone and sends once when back online");

    if (qaDir) {
      await page.getByRole("button",{name:"My people",exact:true}).click();
      await shot("11-cl-people");
      // v4.21: adding someone stays in the Cell Leader app (it used to open the old full office).
      await page.getByRole("button", { name: /Add someone to my cell/ }).click();
      await page.getByRole("heading", { name: "Add someone" }).waitFor();
      assert(new URL(page.url()).pathname === "/home-cell", "Add someone stays in the Leader app");
      await shot("11b-cl-add-someone");
      reset([{ role: "cell_leader", cell_id: cell.id }]);
      await page.goto(origin + "/home-cell");
      await page.getByRole("button",{name:/^Dues/}).click();
      await shot("07-cl-dues");
      await page.getByRole("button",{name:/^This week/}).first().click();
      await page.getByRole("button",{name:/^Expenses/}).click();
      await shot("cl-expenses");
    }

    // Use the real Next route against the local RPC fixture.
    const verifyLayout = async (name, selector) => {
      const wasDark = !!await page.locator(".lx-dark,.cx-dark").count();
      for (const mode of ["light","dark"]) {
        const toggle = page.getByRole("button",{name:"Switch to "+mode+" mode"});
        if (await toggle.count()) await toggle.first().click();
        for (const width of [320,369,390,834,1440]) {
          await page.setViewportSize({width,height:844});
          await noOverflow(name+" "+width+" "+mode);
          assert.deepEqual(await page.locator(selector).evaluateAll(els=>els.filter(el=>{
            const r=el.getBoundingClientRect();
            return r.height<47.5 || r.left<0 || r.right>innerWidth+1;
          }).map(el=>el.tagName)),[],"Unclipped 48px controls");
          if (width===390 && process.env.VBC_VERIFY_SHOTS) {
            const dir=process.env.VBC_VERIFY_SHOTS;
            fs.mkdirSync(dir,{recursive:true});
            await page.evaluate(async()=>{await document.fonts.ready; scrollTo(0,0);});
            await page.screenshot({path:dir+"/"+name+"-"+mode+".png",fullPage:true});
          }
        }
      }
      if(!wasDark) await page.getByRole("button",{name:"Switch to light mode"}).first().click();
      await page.setViewportSize({width:390,height:844});
    };
    reset([{role:"cell_leader",cell_id:cell.id}]);
    for(const [i,p] of people.entries()) verifiedRows.set(uid(730+i),{
      other_names:p.other_names,surname:p.surname,phone:i?p.phone:"",birthday:"",address:"",
      occupation:"",attending:i===2?"yes":"",revision:"v1",
    });
    lf.memberships[0].care_members = {...people[0],phone:null};
    await page.goto(origin+"/home-cell");
    await page.getByRole("button",{name:"My people",exact:true}).click();
    await page.getByText("1 of 3 verified").waitFor();
    await verifyLayout("roster",".mv-row button,.mv-options button");
    await page.getByRole("button",{name:/No phone · 1/}).click();
    assert.equal(await page.locator(".mv-row").count(),1);
    await page.getByRole("button",{name:"Verify details for Ada Fixture"}).click();
    const form=page.locator(".mv-form");
    await form.getByLabel("Other names").fill("Ada Joy");
    await form.getByLabel(/Home address/).fill("10 Example Road");
    await form.getByLabel(/Occupation/).fill("Teacher");
    await form.getByLabel("Birthday month").selectOption("02");
    await form.getByLabel("Birthday day").selectOption("29");
    await form.getByRole("button",{name:"Not sure"}).click();
    await form.getByRole("button",{name:"Save as pending"}).click();
    await page.getByText(/Verification is still pending/).waitFor();
    await page.getByRole("button",{name:"Verify details for Ada Joy Fixture"}).click();
    await form.getByRole("button",{name:"Yes"}).click();
    await verifyLayout("verify",".mv-form :is(button,input,textarea,select)");
    const phone=form.getByLabel(/Phone number/), submit=form.getByRole("button",{name:"Save and verify"});
    await phone.fill("08015550123");
    await submit.click();
    await form.getByText(/already in use/).waitFor();
    assert.equal(await form.getByLabel(/Occupation/).inputValue(),"Teacher");
    await phone.fill("08015550124");
    await submit.click();
    await form.getByRole("button",{name:"Discard changes and reload"}).click();
    await phone.waitFor();
    assert.equal(await phone.inputValue(),"","Stale edits must be discarded without resubmitting");
    assert.equal(memberChecks.filter(b=>b.p_action==="save").length,3);
    await phone.fill("08015550189");
    await form.getByRole("button",{name:"No",exact:true}).click();
    await submit.click();
    await page.getByText("2 of 3 verified").waitFor();
    assert.equal(verifiedRows.get(uid(730)).birthday,"02-29");
    assert.equal(verifiedRows.get(uid(730)).attending,"no");
    assert(memberChecks.every(b=>b.p_actor===me));
    assert.equal(await page.locator('a[href="tel:08015550189"]').count(),1);
    assert.equal(await page.evaluate(async()=> (await fetch("/api/home-cell/import-review")).status),403);
    assert.equal(await page.evaluate(async()=> (await fetch("/api/home-cell/member-verification?action=progress")).status),403);
    // v4.24.1: a Cell Leader cannot read the Church member record through the Coordinator route.
    assert.equal(await page.evaluate(async()=> (await fetch("/api/home-cell/member-details?membership=00000000-0000-4000-8000-000000000001")).status),403);
    assert.equal(await page.evaluate(async()=> (await fetch("/api/home-cell/member-details?membership=not-an-id")).status),404);
    console.log("PASS leader verifies own member, saves pending, resolves conflicts, updates roster and cannot open progress");

    // ---- No meeting ----
    reset([{ role: "cell_leader", cell_id: cell.id }]);
    lf.roles.push({ user_id: uid(793), role: "area_leader", area_id: area.id, cell_id: null, name: "Ngozi Area", phone: "+2348035550002" });
    writes.length = 0;
    await page.goto(origin + "/home-cell");
    await page.getByRole("button", { name: "Not meeting this week?" }).click();
    await shot("09-cl-nomeeting");
    // v4.24.2: a reason is required and goes with the report; the button names the Area Leader when there is one.
    const tell = page.getByRole("button", { name: "Tell my Area Leader" });
    assert.ok(await page.getByText("Call your Area Leader").count(), "Cell Leaders call their Area Leader first");
    assert.equal(await tell.isDisabled(), true, "No meeting needs a reason first");
    await page.getByLabel("Why didn’t you meet?").fill("Heavy rain, the host was away");
    await tell.click();
    await page.getByRole("heading", { name: "DONE. THANK YOU!" }).waitFor();
    assert.equal(writes[0].action, "no_meeting");
    assert.equal(writes[0].meeting_date, sunday);
    assert.equal(writes[0].notes, "Heavy rain, the host was away");
    await page.getByRole("button", { name: "Back to This week" }).click();
    await page.getByText("No meeting this week.").waitFor();
    await page.getByRole("button", { name: /Switch to dark mode/ }).click();
    assert(await page.locator(".lx-app.lx-dark").count(), "Dark mode switch");
    await page.getByRole("button", { name: /Switch to light mode/ }).click();
    // v4.21: on phones Help sits in the Menu sheet.
    await page.locator(".op-dock").getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "How to use this app" }).click();
    await shot("12-help");
    assert.equal(await page.locator(".lx-card").filter({ hasText: "Your Area Leader" }).getByRole("link", { name: "Call" }).first().getAttribute("href"), "tel:+2348035550002", "Area Leader is listed first for a Cell Leader");
    assert.equal(await page.locator(".lx-card").filter({ hasText: "Your Coordinator" }).getByRole("link", { name: "Call" }).first().getAttribute("href"), "tel:+2348035550000", "Call your Coordinator uses the saved phone");
    console.log("PASS leader app: No meeting in one tap, dark mode, Call your Coordinator");

    // ---- v4.15: record or fix an earlier week; history of sent reports ----
    await page.getByRole("button", { name: "This week", exact: true }).click();
    await page.getByRole("button", { name: "Past weeks" }).click();
    const weekSel = page.getByLabel("Which week?");
    await weekSel.waitFor();
    const weekOptions = await weekSel.locator("option").allTextContents();
    assert.equal(weekOptions.length, 9, "Week picker offers this week and the 8 before it");
    assert(weekOptions[0].startsWith("This week") && weekOptions[1].startsWith("Last week"), "Week picker labels this week and last week");
    const pastValue = await weekSel.locator("option").nth(2).getAttribute("value");
    await weekSel.selectOption(pastValue);
    await page.getByText(/filling in a past week/).waitFor();
    await page.getByRole("button", { name: "We didn’t meet that week?" }).waitFor();
    await shot("12e-past-week");
    await page.getByRole("button", { name: /Attendance/ }).click();
    const pastLong = await page.evaluate((d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" }), pastValue);
    await page.locator(".lx-top").getByText(new RegExp(pastLong.replace(/\s+/g, "\\s+"))).waitFor();
    await page.getByRole("button", { name: "This week", exact: false }).first().click();
    await page.getByRole("button", { name: "Back to this week" }).click();
    assert.equal(await page.getByText(/filling in a past week/).count(), 0, "Back to this week clears the past-week banner");
    await page.getByRole("button", { name: "History", exact: true }).click();
    await page.getByRole("heading", { name: "My sent reports" }).waitFor();
    assert.equal(await page.getByLabel("Month").locator("option").count(), 12, "History offers the last 12 months");
    await page.waitForFunction(() => !document.body.innerText.includes("Loading "));
    await shot("12f-history");
    if (await page.locator(".lx-hist").count()) {
      await page.locator(".lx-hist summary").first().click();
      await page.locator(".lx-hist-b").first().waitFor();
    } else await page.getByText(/Nothing recorded in/).waitFor();
    await page.getByRole("button", { name: "Back" }).click();
    console.log("PASS v4.15 weeks: picker covers 9 weeks, past-week banner and wording, screens follow the chosen week, history by month");

    // ---- v4.17: church services recorded by the Cell Leader ----
    {
      const svcPosts = [];
      const lastSun = (() => { const t = new Date(today + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - t.getUTCDay()); return t.toISOString().slice(0, 10); })();
      const lastTue = (() => { const t = new Date(today + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() - 2 + 7) % 7)); return t.toISOString().slice(0, 10); })();
      const svc = { access: "cell", today, dates: [{ kind: "sunday", date: lastSun }, { kind: "tuesday", date: lastTue }], sessions: [{ id: uid(940), kind: "tuesday", date: lastTue, status: "held", note: null, version: 3, marks: { [people[0].id]: "present" } }], members: people.map((p) => ({ id: p.id, name: p.other_names + " " + p.surname, current: true })) };
      await page.route("**/api/home-cell/services**", async (route) => {
        if (route.request().method() === "POST") {
          const b = route.request().postDataJSON();
          svcPosts.push(b);
          const ex = svc.sessions.find((x) => x.kind === b.kind && x.date === b.date);
          if (ex && ex.version !== b.version) return route.fulfill({ status: 409, json: { message: "Someone else saved this service a moment ago. Refresh, check, then save again." } });
          const sess = ex || { id: uid(941 + svc.sessions.length), kind: b.kind, date: b.date, status: "held", note: null, version: 0, marks: {} };
          for (const [k, v] of Object.entries(b.marks)) { if (v === null) delete sess.marks[k]; else sess.marks[k] = v; }
          sess.version++; sess.status = b.status;
          if (!ex) svc.sessions.push(sess);
          return route.fulfill({ json: { ok: true, session: sess } });
        }
        return route.fulfill({ json: svc });
      });
      await page.getByRole("button", { name: /Church services/ }).click();
      await page.getByRole("heading", { name: "Church services" }).waitFor();
      assert.equal(await page.getByRole("radio", { name: "Late" }).count(), 0, "Late is not offered");
      await page.locator(".lx-count").waitFor();
      assert((await page.locator(".lx-count").innerText()).includes("3 not recorded"), "Unmarked people are Not recorded, not absent");
      await page.getByRole("button", { name: "Everyone came" }).click();
      await page.getByRole("radiogroup", { name: people[1].other_names + " " + people[1].surname }).getByRole("radio", { name: "Came" }).click();
      assert((await page.locator(".lx-count").innerText()).includes("1 not recorded"), "Tapping again clears back to Not recorded");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await page.getByText(/Sunday service on .* saved/).waitFor();
      const sp = svcPosts.at(-1);
      assert(sp.kind === "sunday" && sp.date === lastSun && sp.version === 0 && Object.keys(sp.marks).length === 2 && !(people[1].id in sp.marks), "Only marked people are sent; the cleared one stays unrecorded");
      await page.getByLabel("Which service?").selectOption("tuesday");
      await page.waitForFunction(() => document.querySelector(".lx-count")?.textContent.includes("1 came · 0 absent · 2 not recorded"));
      assert.equal(await page.getByRole("radiogroup", { name: people[0].other_names + " " + people[0].surname }).getByRole("radio", { name: "Came" }).getAttribute("aria-checked"), "true", "Tuesday shows its own saved marks, separate from Sunday");
      await shot("17f-church-services");
      await page.getByRole("radiogroup", { name: people[2].other_names + " " + people[2].surname }).getByRole("radio", { name: "Absent" }).click();
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText(/Tuesday midweek service on .* saved/).waitFor();
      assert.equal(svcPosts.at(-1).version, 3, "Correction sends the saved version");
      await page.unroute("**/api/home-cell/services**");
      await page.getByRole("button", { name: "Back" }).click();
      console.log("PASS v4.17 church services: no Late, not-recorded kept apart from absent, everyone came, clear a mark, Sunday and Tuesday separate, correction with version");
    }

    // ---- v4.15: a PIN leader changes their own PIN; forgotten PIN reset by email code ----
    assert.equal(await page.getByRole("button", { name: "Change my PIN" }).count(), 0, "Change my PIN hidden for password accounts");
    lf.pinLogin = true;
    await page.reload();
    await page.locator(".op-dock").getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Change my PIN" }).click();
    await page.getByRole("heading", { name: "Change my PIN" }).waitFor();
    const pinCalls = [];
    await page.route("**/api/home-cell/pin/change", async (route) => {
      const body = route.request().postDataJSON();
      pinCalls.push(body);
      await route.fulfill(body.current === "0427"
        ? { json: { message: "PIN changed. Use your new PIN next time you sign in." } }
        : { status: 400, json: { message: "Your current PIN is not right. Try again." } });
    });
    const saveBtn = page.locator(".lx-stick .lx-btn");
    assert(await saveBtn.isDisabled(), "Save waits for all three boxes");
    await page.getByLabel("Current PIN").fill("12ab34");
    assert.equal(await page.getByLabel("Current PIN").inputValue(), "1234", "PIN boxes keep digits only, four at most");
    await page.getByLabel("Current PIN").fill("0427");
    await page.getByLabel("New PIN", { exact: true }).fill("0591");
    await page.getByLabel("New PIN again").fill("0592");
    await page.getByText("The two new PINs don’t match.").waitFor();
    assert(await saveBtn.isDisabled(), "Mismatched new PINs can't be saved");
    await page.getByLabel("New PIN again").fill("0591");
    await shot("12b-change-pin");
    await saveBtn.click();
    await page.getByText("PIN changed. Use your new PIN next time you sign in.").waitFor();
    assert.deepEqual(pinCalls[0], { current: "0427", next: "0591" }, "Leading zeroes kept in both PINs");
    await page.getByLabel("Current PIN").fill("1111");
    await page.getByLabel("New PIN", { exact: true }).fill("0591");
    await page.getByLabel("New PIN again").fill("0591");
    await saveBtn.click();
    await page.getByText("Your current PIN is not right. Try again.").waitFor();
    await page.unroute("**/api/home-cell/pin/change");
    lf.pinLogin = false;

    const resetCalls = [];
    await page.route("**/api/home-cell/pin/forgot", (route) => { resetCalls.push(["forgot", route.request().postDataJSON()]); return route.fulfill({ json: { message: "If that account can reset its PIN by email, a code is on its way to the email address on the account. No email after a few minutes? Ask your Coordinator to reset your PIN." } }); });
    await page.route("**/api/home-cell/pin/reset", (route) => { resetCalls.push(["reset", route.request().postDataJSON()]); return route.fulfill({ json: { message: "PIN reset. Sign in with your new PIN.", next: "/home-cell/login" } }); });
    await page.goto(origin + "/home-cell/login");
    await page.getByRole("link", { name: "Forgot PIN?" }).click();
    await page.getByRole("heading", { name: "Reset your PIN" }).waitFor();
    await shot("12c-forgot-pin");
    await page.getByLabel("Email or phone number you sign in with").fill("08031234567");
    await page.getByRole("button", { name: "Email me a code" }).click();
    await page.getByText(/a code is on its way/).waitFor();
    await page.getByLabel("Code from the email").fill("123 456");
    await page.getByLabel("New PIN (4 digits)").fill("0088");
    await page.getByLabel("New PIN again").fill("0088");
    await shot("12d-reset-pin");
    await page.getByRole("button", { name: "Save new PIN" }).click();
    await page.getByRole("link", { name: "Sign in with my new PIN" }).waitFor();
    assert.deepEqual(resetCalls, [["forgot", { identifier: "08031234567" }], ["reset", { identifier: "08031234567", code: "123456", next: "0088" }]], "Reset sends the identifier, the code and the new PIN with its leading zeroes");
    await page.unroute("**/api/home-cell/pin/forgot");
    await page.unroute("**/api/home-cell/pin/reset");
    console.log("PASS v4.15 PINs: Change my PIN only for PIN leaders, digits only, mismatch blocked, leading zeroes kept, Forgot PIN email reset");

    // ---- Area Leader: approve and send back ----
    const submitted = (id, c) => ({ id, cell_id: c, meeting_date: sunday, starts_at: "18:00", ends_at: "19:00", notes: "Prayer for Kemi", status: "submitted", version: 3, submitted_at: new Date().toISOString(), submitted_by: uid(791) });
    reset([{ role: "area_leader", area_id: area.id }], {});
    lf.meetings = [submitted(uid(850), cellB.id)];
    lf.attendance = [{ id: uid(851), meeting_id: uid(850), member_id: uid(799), visitor_name: null, status: "present" }];
    lf.approvable = [uid(850)]; lf.reviewable = [uid(850)];
    writes.length = 0;
    await page.goto(origin + "/home-cell");
    if (qaDir) {
      await page.getByRole("button", {name:/Review 1 report/}).waitFor();
      await shot("13-al-week");
      await page.getByRole("button", {name:"Cells",exact:true}).click();
      await shot("17-al-cells");
      await page.getByRole("button", {name:"This week",exact:true}).click();
    }
    await page.getByRole("button", { name: /Review 1 report/ }).click();
    await page.getByRole("heading", { name: "Check the report" }).waitFor();
    await shot("14-al-review");
    await page.getByRole("button", { name: /Approve/ }).click();
    await page.getByRole("heading", { name: "APPROVED" }).waitFor();
    await checkMode(".lx-app");
    await shot("16-al-approved");
    assert.equal(writes[0].action, "approve");
    await noOverflow("Approved");
    reset([{ role: "area_leader", area_id: area.id }]);
    lf.meetings = [submitted(uid(860), cellB.id)];
    lf.attendance = [{ id: uid(861), meeting_id: uid(860), member_id: uid(799), visitor_name: null, status: "present" }];
    lf.approvable = [uid(860)]; lf.reviewable = [uid(860)];
    writes.length = 0;
    await page.goto(origin + "/home-cell");
    await page.getByRole("button", { name: /Review 1 report/ }).click();
    await page.getByRole("button", { name: /Send back/ }).click();
    await page.getByLabel("What should Grace fix?").fill("Please add the dues");
    await shot("15-al-sendback");
    await page.getByRole("button", { name: /Send back to Grace/ }).click();
    await page.locator(".lx-hello-h").first().waitFor();
    assert.deepEqual([writes[0].action, writes[0].reason], ["correction", "Please add the dues"]);
    console.log("PASS leader app: Area Leader reviews, approves, and sends back with a reason");

    // ---- v4.25 Area Leader monthly report: cell visits + new members (route mocked; the route has its own checks) ----
    {
      reset([{ role: "area_leader", area_id: area.id }]);
      const month = today.slice(0, 7);
      let visits = [];
      let report = null;
      const posts = [];
      const body = () => ({ month, today, needed: 2, canEdit: [area.id], areas: [{ id: area.id, name: area.name || "Mokola", cells: [{ id: cell.id, name: cell.name }, { id: cellB.id, name: cellB.name }],
        visits, members: [{ queue_id: uid(870), name: "Tolu Fixture", phone: "+2348035550190", joined_on: today, placed_on: today, cell_id: cellB.id, came: 0, carried: false, report }] }] });
      await page.route("**/api/home-cell/area-report**", async (route) => {
        const req = route.request();
        if (req.method() === "POST") {
          const b = JSON.parse(req.postData() || "{}");
          posts.push(b);
          if (b.action === "visit_add") visits = [{ id: uid(871), cell_id: b.cell_id, visited_on: b.visited_on, remarks: b.remarks, recorded_by: "x", own: false }];
          if (b.action === "member_report") report = { status: b.status, reason: b.reason || null, action: b.action_text || null, check_on: b.check_on || null, updated_at: today };
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body()) });
      });
      await page.goto(origin + "/home-cell");
      const card = page.locator(".am-card");
      await card.waitFor();
      assert.ok((await card.innerText()).includes("2 more needed"), "the card says how many visits are still needed");
      if (process.env.AREA_SHOTS) { fs.mkdirSync(process.env.AREA_SHOTS, { recursive: true }); await page.screenshot({ path: process.env.AREA_SHOTS + "/al-home.png", fullPage: true }); }
      await card.getByRole("button", { name: /Record a cell visit/ }).click();
      await page.getByRole("button", { name: new RegExp(cellB.name) }).click();
      const save = page.getByRole("button", { name: "Save visit" });
      assert.equal(await save.isDisabled(), true, "a visit needs remarks");
      await page.getByLabel(/Remarks/).fill("12 came, good Bible study.");
      if (process.env.AREA_SHOTS) await page.screenshot({ path: process.env.AREA_SHOTS + "/al-visit.png", fullPage: true });
      await save.click();
      await page.getByText("Visit saved.").waitFor();
      assert.deepEqual([posts[0].action, posts[0].cell_id, posts[0].remarks, posts[0].visited_on], ["visit_add", cellB.id, "12 came, good Bible study.", today]);
      await page.getByText("Cell visits · 1 of 2").waitFor();
      await page.getByRole("button", { name: "Not yet" }).click();
      await page.getByRole("button", { name: "Couldn’t reach them" }).click();
      await page.getByLabel("What are you doing about it?").fill("The Cell Leader will visit on Saturday");
      if (process.env.AREA_SHOTS) await page.screenshot({ path: process.env.AREA_SHOTS + "/al-notyet.png", fullPage: true });
      await page.getByRole("button", { name: "Save update" }).click();
      await page.getByText(/Update saved/).waitFor();
      assert.deepEqual([posts[1].action, posts[1].status, posts[1].reason, posts[1].action_text], ["member_report", "not_yet", "unreachable", "The Cell Leader will visit on Saturday"]);
      assert.ok(posts[1].check_on > today, "a check-again date is in the future");
      await page.getByText("Not yet · Couldn’t reach them").waitFor();
      await noOverflow("Area Leader monthly report");
      if (process.env.AREA_SHOTS) await page.screenshot({ path: process.env.AREA_SHOTS + "/al-month.png", fullPage: true });
      await page.unroute("**/api/home-cell/area-report**");
      console.log("PASS leader app: Area Leader records a cell visit and reports on a new member");
    }

    // ---- Both roles ----
    reset([{ role: "cell_leader", cell_id: cell.id }, { role: "area_leader", area_id: area.id }]);
    await page.goto(origin + "/home-cell");
    await page.getByText("YOUR CELL · MOKOLA CENTRAL").waitFor();
    await page.getByText(/YOUR AREA ·/).waitFor();
    await page.getByText("Your own cell’s report goes to").waitFor();
    await shot("18-al-both");
    await page.getByRole("button", { name: /Open my cell’s week/ }).click();
    await page.getByRole("heading", { name: "My cell" }).waitFor();
    await noOverflow("Both roles");
    await shot("dual-cell");
    await page.goto(origin + "/home-cell?full=1");
    await page.locator(".hc-app").waitFor();
    console.log("PASS leader app: both roles on one home screen; full office still reachable");

    // ---------------- v4.14: directions, photos, Area overview + monthly report, Coordinator app ----------------
    {
      const prevMonth = (() => { const [y, m] = today.split("-").map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7) + "-01"; })();
      const previousMonthForTest=m=>{const [y,n]=m.split("-").map(Number);return new Date(Date.UTC(y,n-2,1)).toISOString().slice(0,7)+"-01"};
      const posts = [];
      let ex = { ready: true, directions: { [cell.id]: { landmark: "White gate with a mango tree", map_url: null }, [cellB.id]: { landmark: null, map_url: null } }, areaReports: [], photos: [] };
      let monthFailure=false;
      await page.route("**/api/home-cell/extras?*", route => monthFailure ? route.fulfill({status:503,json:{message:"Monthly data temporarily unavailable"}}) : route.fulfill({json:ex}));
      for (const path of ["area-reports", "directions"])
        await page.route("**/api/home-cell/" + path, async (route) => {
          const b = JSON.parse(route.request().postData() || "{}");
          posts.push({ path, ...b });
          if (path === "area-reports") {
            const r = ex.areaReports.find((x) => x.area_id === b.area_id && x.report_month === b.report_month);
            const status = { save: "draft", submit: "submitted", approve: "approved", correction: "correction_requested" }[b.action];
            if (r) Object.assign(r, { status, version: r.version + 1, notes: b.notes && Object.keys(b.notes).length ? b.notes : r.notes });
            else ex.areaReports.push({ id: "ar1", area_id: b.area_id, report_month: b.report_month, status, notes: b.notes || {}, version: 1, submitted_by: me, submitted_at: null, reviewed_by: null, reviewed_at: null, review_reason: null });
          } else ex.directions[b.cell_id] = { landmark: b.landmark, map_url: b.map_url || null };
          return route.fulfill({ json: { ok: true, result: { id: b.cell_id || "ar1" } } });
        });
      let uploads = 0;
      await page.route("**/api/home-cell/photos**", async (route) => {
        const req = route.request();
        if (req.method() === "PUT") {
          uploads++;
          assert((req.headers()["content-type"] || "").includes("multipart/form-data"), "Photo is sent as a form upload");
          const m = lf.meetings[lf.meetings.length - 1];
          ex.photos.push({ id: uid(990), meeting_id: m.id, caption: "Praise time", url: null, created_at: today });
          return route.fulfill({ json: { ok: true, result: { id: uid(990) } } });
        }
        ex.photos = [];
        return route.fulfill({ json: { ok: true } });
      });

      // Cell Leader: Photos task and where we meet
      reset([{ role: "cell_leader", cell_id: cell.id }], { announcements: [{ id: "an1", cell_id: null, area_id: null, title: "Leaders' meeting this Saturday", body: "10 am at church.", created_at: today + "T09:00:00Z" }] });
      cell.address = "12 Oluyole Close, Bodija";
      await page.goto(origin + "/home-cell");
      await page.getByText("FROM THE COORDINATOR", { exact: false }).waitFor();
      await page.getByText("White gate with a mango tree").waitFor();
      assert((await page.getByRole("link", { name: "Directions" }).getAttribute("href")).includes("google.com/maps"), "Directions open Google Maps");
      await page.getByRole("button", { name: /^Photos/ }).click();
      await page.getByRole("heading", { name: "Photos" }).waitFor();
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8DwnwEJMDGgAQYGBgB1NgL+0kG5zAAAAABJRU5ErkJggg==", "base64");
      await page.locator('input[type="file"]').setInputFiles({ name: "meeting.png", mimeType: "image/png", buffer: png });
      await page.getByText("Photo saved").waitFor();
      await shot("v414-cl-photos", [[390, 844]]);
      assert.equal(uploads, 1, "One photo uploaded");
      await noOverflow("Photos");
      console.log("PASS v4.14 cell leader: announcement on home, directions with landmark, photo upload made smaller on the phone");

      // Area Leader: announcement share, WhatsApp reminders, Overview, monthly report, directions
      reset([{ role: "area_leader", area_id: area.id }], { announcements: [{ id: "an1", cell_id: null, area_id: null, title: "Leaders' meeting this Saturday", body: "10 am at church.", created_at: today + "T09:00:00Z" }] });
      ex.photos = [];
      await page.goto(origin + "/home-cell");
      await page.getByRole("link", { name: /Share with my Cell Leaders/ }).waitFor();
      assert((await page.getByRole("link", { name: /Share with my Cell Leaders/ }).getAttribute("href")).startsWith("https://wa.me/?text="), "Announcement shares to WhatsApp");
      await page.locator(".op-dock").getByRole("button", { name: "Add, open quick actions", exact: true }).click();
      await page.getByRole("dialog", { name: "Quick actions" }).getByRole("button", { name: /^Area\s*overview$/ }).click();
      await page.getByRole("heading", { name: "Area overview" }).waitFor();
      await page.getByText("Needs your attention").waitFor();
      assert((await page.getByRole("link", { name: "Remind" }).first().getAttribute("href")).startsWith("https://wa.me/2348035550001?text="), "Area Leader reminds the Cell Leader on WhatsApp");
      await noOverflow("Area overview");
      await shot("v414-al-overview", [[390, 844]]);
      await page.locator(".op-dock").getByRole("button", { name: "Add, open quick actions", exact: true }).click();
      await page.getByRole("dialog", { name: "Quick actions" }).getByRole("button", { name: /^Monthly\s*report$/ }).click();
      await page.getByLabel(/Good news/).fill("Two visitors joined Bodija North");
      await shot("v414-al-report", [[390, 844]]);
      await page.getByRole("button", { name: /^Send$/ }).click();
      await page.getByText("Sent to the Coordinator.").waitFor();
      const sent = posts.find((x) => x.path === "area-reports" && x.action === "submit");
      assert(sent && sent.report_month === prevMonth && sent.notes.high.includes("Two visitors"), "Monthly report sent for last month with notes");
      await noOverflow("Area report");
      // A past report outside the weekly window must load that month, not manufacture zeros.
      const earlier=previousMonthForTest(prevMonth);
      ex.areaReports.push({id:"older",area_id:area.id,report_month:earlier,status:"approved",notes:{high:"Historical report retained"},version:2});
      const requests=[];
      const watch=r=>{if(r.url().includes("/api/home-cell/workspace?"))requests.push(r.url())};
      page.on("request",watch);
      monthFailure=true;
      await page.getByRole("button",{name:"Earlier",exact:true}).click();
      await page.getByRole("alert").filter({hasText:"Monthly data temporarily unavailable"}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Send",exact:true}).count(),0,"Never show a blank writable report after failed loading");
      monthFailure=false;
      await page.getByRole("button",{name:"Retry loading month",exact:true}).click();
      await page.getByText("Approved by the Coordinator.").waitFor();
      assert(requests.some(url=>new URL(url).searchParams.get("from")===earlier),"Earlier month fetches full month");
      assert.equal(await page.getByLabel(/Good news/).inputValue(),"Historical report retained");
      await page.getByRole("button",{name:"Later",exact:true}).click();
      await page.getByText("Sent to the Coordinator.").waitFor();
      page.off("request",watch);
      console.log("PASS v4.14.1 monthly navigation fetches complete month and retains historical approved notes");

      await page.locator(".lx-back").click();
      await page.locator(".lx-hello-h").first().waitFor();
      await page.getByRole("button", { name: "Cells", exact: true }).click();
      await page.getByRole("button", { name: "Edit directions for Bodija North" }).click();
      await page.getByLabel("How to find it").fill("Opposite the police station, blue house");
      await page.getByRole("button", { name: "Save" }).click();
      await page.getByRole("heading", { name: "Cells" }).waitFor();
      assert(posts.some((x) => x.path === "directions" && x.landmark.includes("blue house")), "Area Leader saves directions");
      console.log("PASS v4.14 area leader: WhatsApp share and reminders, Overview, monthly report to Coordinator, directions");

      await page.getByText("Help record a report",{exact:true}).first().click();
      await page.getByLabel(/Why are you helping/).first().fill("Paper report received");
      await page.getByRole("button",{name:"Choose week and record"}).first().click();
      await page.getByRole("heading",{name:"Assisted report"}).waitFor();
      await noOverflow("Assisted reporting");
      const assistStart=writes.length;
      await page.getByRole("button",{name:/^Attendance/}).click();
      await page.getByRole("button",{name:"Everyone came"}).click();
      await page.getByRole("button",{name:"Save",exact:true}).click();
      await page.getByRole("button",{name:/Check and send for review/}).click();
      await page.getByRole("button",{name:/Send for approval/}).click();
      await page.getByRole("heading",{name:"SENT. THANK YOU!"}).waitFor();
      const assisted=writes.slice(assistStart);
      assert(assisted.some(x=>x.action==="attendance") && assisted.at(-1).action==="submit");
      assert(assisted.every(x=>x.assist_reason==="Paper report received"));
      console.log("PASS Area Leader records attendance and submits with a reason");
      // Password-only Church Admin, no coordinator assignment. Access the real
      // Next route with a mocked Supabase response, then try it again as a leader.
      reset([{ role:"church_admin" }], {churchAdmin:true});
      await page.setViewportSize({width:320,height:740});
      // Changing just a fragment keeps the previous role's document alive.
      await page.goto("about:blank");
      await page.goto(origin + "/home-cell#data-review");
      const adminReview = page.locator(".ir");
      await adminReview.getByText("Review decisions completed").waitFor();
      assert.equal(await page.locator(".cx-people-tabs").count(),0);
      assert.equal(await adminReview.getByText(/Verification progress/).count(),0);
      await noOverflow("Admin review at 320");
      await page.setViewportSize({width:1440,height:900});
      const sidebar = page.locator(".cx-side");
      const reviewLink = sidebar.getByRole("button",{name:"Data review",exact:true});
      assert.equal(await reviewLink.getAttribute("aria-current"),"page");
      await sidebar.getByRole("button",{name:"People",exact:true}).click();
      await page.getByRole("tab",{name:"Members",exact:true}).waitFor();
      assert.equal(await page.getByRole("tab",{name:"Data review"}).count(),0);
      assert.equal(await page.getByRole("tab",{name:"Verification",exact:true}).count(),0);
      await reviewLink.click();
      await adminReview.getByText("Review decisions completed").waitFor();
      assert.equal(new URL(page.url()).hash,"#data-review");
      assert.equal(await page.locator(".cx-crumb b").innerText(),"Data review");
      await page.setViewportSize({width:320,height:740});
      await adminReview.getByRole("button",{name:/Attendance/}).click();
      await adminReview.getByRole("button",{name:/Example Person/}).click();
      const decision = adminReview.getByRole("combobox",{name:"Decision",exact:true});
      const choices = page.locator("dialog.vbc-choices[open]");
      for (const mode of ["light","dark"]) {
        const toggle=page.getByRole("button",{name:"Switch to "+mode+" mode"});
        if (await toggle.count()) await toggle.first().click();
        await decision.click();
        await choices.waitFor();
        assert.equal(await choices.getAttribute("aria-label"),"Decision");
        assert.equal(await choices.evaluate(d=>getComputedStyle(d).colorScheme),mode);
        assert.equal(await choices.evaluate(d=>getComputedStyle(d).backgroundColor),
          await decision.evaluate(d=>getComputedStyle(d).backgroundColor));
        assert(await choices.evaluate(d=>d.scrollWidth <= d.clientWidth + 1 &&
          [...d.querySelectorAll("button")].every(b=>b.offsetHeight>=48)));
        if (process.env.VBC_VERIFY_SHOTS) await page.screenshot({path:process.env.VBC_VERIFY_SHOTS+"/choices-"+mode+".png"});
        await choices.getByRole("button",{name:"Cancel"}).click();
        assert.equal(await decision.inputValue(),"");
        assert(await decision.evaluate(d=>document.activeElement===d));
      }
      await decision.click();
      await choices.getByRole("button",{name:"Keep on hold"}).click();
      assert.equal(await decision.inputValue(),"wait");
      assert.equal(reviewWrites.length,0);
      console.log("PASS Data review: themed menu in both modes, cancel, focus and selection without submission");
      await adminReview.getByLabel(/Reason or evidence/).fill("Awaiting register");
      await adminReview.getByRole("button",{name:"Check decision"}).click();
      await adminReview.getByRole("button",{name:"Confirm and save"}).click();
      await adminReview.getByText("Kept on hold.").waitFor();
      assert.equal(reviewWrites.length,1);
      assert.equal(reviewWrites.pop().p_action,"wait");
      reset([{role:"area_leader",area_id:area.id}]);
      assert.equal(await page.evaluate(async()=> (await fetch("/api/home-cell/import-review")).status),403);
      console.log("PASS Church Admin without coordinator opens Data review and saves a hold; Area Leader blocked");
      // Coordinator app
      await page.goto("about:blank");
      reset([{role:"coordinator"}],{email:emailName});
      await page.goto(origin+"/home-cell");
      await checkGreeting(".cx-head .cx-title, .hcx-hello-h");
      console.log("PASS Coordinator greeting: long fallback fits beside phone controls");
      await page.goto("about:blank");
      reset([{ role: "coordinator" }]);
      lf.roles.push({ user_id: uid(792), role: "area_leader", area_id: area.id, cell_id: null, name: "Ngozi Area", phone: "+2348035550002" });
      ex.areaReports = [{ id: "ar2", area_id: area.id, report_month: prevMonth, status: "submitted", notes: { high: "Mokola grew", prayer: "Jobs" }, version: 3, submitted_by: uid(792), submitted_at: today, reviewed_by: null, reviewed_at: null, review_reason: null }];
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(origin + "/home-cell");
      await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ }).waitFor();
      await page.locator(".cx-bento").getByText("Reports received").waitFor();
      await shot("v414-coord-dashboard", [[1440, 1000], [390, 844]]);
      await page.getByRole("button", { name: /Total Garden\/Mokola\s*Waiting for you/ }).first().click();
      await page.getByText("Mokola grew").waitFor();
      await page.getByRole("button", { name: /Approve report/ }).click();
      await page.getByText(/report approved/).waitFor();
      assert(posts.some((x) => x.path === "area-reports" && x.action === "approve" && x.version === 3), "Coordinator approves the monthly report with its version");
      await page.locator(".cx-side").getByRole("button", { name: "Announcements" }).click();
      await page.getByRole("button", { name: /New announcement/ }).click();
      await page.getByLabel("Title").fill("December theme");
      await page.getByLabel("Message").fill("Grace for every home.");
      await page.getByRole("button", { name: /Post in the app/ }).click();
      await page.getByText("Posted in the app").waitFor();
      assert(writes.some((w) => w.action === "announcement" && w.title === "December theme"), "Announcement posted through the existing workflow");
      assert((await page.locator(".cx-sheet").getByRole("link", { name: /Share on WhatsApp/ }).getAttribute("href")).includes("December%20theme"), "Then shared on WhatsApp");
      await page.getByRole("button", { name: "Not now" }).click();
      await page.locator(".cx-side").getByRole("button", { name: "Home cells" }).click();
      await page.getByText("White gate with a mango tree").waitFor();
      const card = page.locator(".cx-cells article").filter({hasText:cell.name});
      const linkedCard = page.locator(".cx-cells article").filter({hasText:cellB.name});
      const contact = page.locator(".cx-sheet");
      let contactText = "Test Leader (2020): 080 3555 0066";
      const contacts = route => {
        assert.equal(route.request().method(),"GET");
        return route.fulfill({json:{manager:true,areas:[area],contacts:[
          {...cellB,cell_id:cellB.id,leader_details:"Other 08035550077",version:1},
          {...cell,cell_id:cell.id,leader_details:contactText,team_details:"Assistant 08035550088",version:1}
        ]}});
      };
      await page.route("**/api/home-cell/contacts**",contacts);
      assert.equal(await linkedCard.getByText("Call Leader").getAttribute("href"),"tel:+2348035550001");
      await page.getByText("No linked leader",{exact:true}).click();
      assert.equal(await linkedCard.count(),0);
      await page.setViewportSize({width:320,height:740});
      // v4.24 phone: the cell list opens the cell page, which carries the leader contact buttons.
      await noOverflow("Cell list on a phone");
      await checkMode(".cx-app");
      const phoneRow = page.locator(".hcx-cells article").filter({hasText:cell.name});
      await phoneRow.getByRole("button").click();
      const cellPage = page.locator(".hcx-cell");
      await cellPage.waitFor();
      await noOverflow("Cell page contact buttons");
      await cellPage.getByText("Remind Cell Leader").click();
      const draft = contact.getByRole("link",{name:/open WhatsApp/});
      const url = new URL(await draft.getAttribute("href"));
      assert.equal(url.pathname,"/2348035550066");
      assert.ok(url.searchParams.get("text").includes(cell.name));
      assert.ok(url.searchParams.get("text").includes("https://welfarevbc.netlify.app/home-cell/login"));
      await noOverflow("Directory number confirmation");
      await contact.getByText("Back",{exact:true}).click();
      contactText = "Two options: 08035550055 / 08035550044";
      await cellPage.getByText("Call Leader").click();
      await contact.getByText(/Two options/).waitFor();
      assert.equal(await contact.locator("a").count(),0);
      await contact.getByText(/Directory · .*0044/).click();
      assert.equal(await contact.getByRole("link").getAttribute("href"),"tel:+2348035550044");
      await contact.getByText("Back",{exact:true}).click();
      // "See all" lists every member of that cell (it used to search for the cell name and find nobody).
      const cellMembers = await cellPage.locator(".hcx-line.btn").count();
      await cellPage.getByRole("button",{name:"See all"}).click();
      await page.getByText("Show every cell").waitFor();
      assert.ok(await page.locator(".cx-list .cx-item").count() >= cellMembers, "See all shows the cell's members");
      assert.equal(await page.locator(".cx-list .cx-item").filter({hasNotText:cell.name}).count(), 0, "See all shows only that cell");
      await page.getByText("Show every cell").click();
      await page.locator('nav[aria-label="Home Cell Office menu"]').getByRole("button",{name:"Cells",exact:true}).click();
      await page.setViewportSize({width:1440,height:1000});
      await page.getByText("Show all leaders",{exact:true}).click();
      console.log("PASS Home cells: linked shortcuts, pre-login directory, separate numbers, no cross-cell fallback");
      let createTries=0,createKey="";
      await page.route("**/api/home-cell/cells",async route=>{
        const b=route.request().postDataJSON();createTries++;
        if(createTries===1){createKey=b.request_id;return route.fulfill({status:503,json:{message:"Connection interrupted. Retry."}})}
        assert.equal(b.request_id,createKey,"Retry keeps same creation key");
        assert.equal(b.landmark,"Behind fixture market");
        return route.fulfill({json:{ok:true,result:{id:uid(998)}}});
      });
      await page.getByRole("button",{name:"Add home cell",exact:true}).click();
      const dialog=page.locator(".cx-sheet");
      await dialog.getByLabel("Name",{exact:true}).fill("Retry fixture cell");
      await dialog.getByLabel("Street address",{exact:true}).fill("1 Fictional Road");
      await dialog.getByLabel(/How to find it/).fill("Behind fixture market");
      await dialog.getByRole("button",{name:"Add home cell",exact:true}).click();
      await dialog.getByRole("alert").filter({hasText:"Connection interrupted"}).waitFor();
      assert.equal(await dialog.getByLabel("Name",{exact:true}).inputValue(),"Retry fixture cell");
      await dialog.getByRole("button",{name:"Add home cell",exact:true}).click();
      await page.getByText("Retry fixture cell added",{exact:true}).waitFor();
      assert.equal(createTries,2);await page.unroute("**/api/home-cell/cells");
      console.log("PASS v4.14.1 cell creation keeps form and idempotency key after failed request");
      await page.locator(".cx-side").getByRole("button", { name: "Reports", exact: true }).click();
      await page.getByRole("tab", { name: /Weekly cell reports/ }).waitFor();
      const missing = page.getByRole("button",{name:/^Outstanding ·/});
      await missing.click();
      assert.equal(await missing.getAttribute("aria-pressed"),"true");
      assert.equal(await page.locator(".cx-list .cx-item").count(), await page.locator(".cx-list .cx-item").filter({hasText:"Not sent"}).count());
      contactText = "";
      await page.locator(".cx-list .cx-item").filter({hasText:cell.name}).first().click();
      await contact.getByText("Remind Cell Leader").click();
      await contact.getByText(/Enter the current leader/).waitFor();
      await contact.getByRole("textbox").fill("123");
      assert.equal(await draft.count(),0);
      await contact.getByRole("textbox").fill("08035550099");
      assert.equal(new URL(await draft.getAttribute("href")).pathname,"/2348035550099");
      await contact.getByText("Back",{exact:true}).click();
      await contact.getByText("Call Leader").waitFor();
      await contact.getByText("Close",{exact:true}).click();
      console.log("PASS Outstanding report: missing account and directory phone, validated one-time number");
      await page.getByRole("button",{name:/^Reports received ·/}).click();
      assert.equal(await page.locator(".cx-list .cx-item").filter({hasText:"Not sent"}).count(),0);
      console.log("PASS weekly outstanding and received filters");
      await page.locator(".cx-side").getByRole("button",{name:"Home cells"}).click();
      const dirMock=route=>route.fulfill({json:{cells:[cell,cellB],areas:[area]}});
      const leadMock=route=>route.fulfill({json:{leaders:[
        {id:uid(930),user_id:uid(931),role:"cell_leader",name:"Test successor",email:"test@example.test",cell_id:cellB.id,area_id:area.id}
      ]}});
      await page.route("**/api/home-cell/directory",dirMock);
      await page.route("**/api/home-cell/leaders",leadMock);
      await card.getByText("Change Leader").click();
      await page.setViewportSize({width:390,height:844});
      await page.getByLabel("Find the new leader").fill("successor");
      await checkMode(".cx-app");
      await page.getByText(/Assign · Test successor/).click();
      await page.getByRole("dialog").getByText("Cell leader · "+cell.name+" · "+area.name,{exact:true}).waitFor();
      await noOverflow("Cell handover");
      await page.keyboard.press("Escape");
      await page.getByText("Back to Home cells").click();
      await card.waitFor();
      await page.setViewportSize({width:1440,height:1000});
      await page.unroute("**/api/home-cell/leaders",leadMock);
      await page.unroute("**/api/home-cell/directory",dirMock);
      await page.unroute("**/api/home-cell/contacts**",contacts);
      console.log("PASS Change Leader preselects the exact cell and area for an existing leader");
      await page.locator(".cx-side").getByRole("button", { name: "Leaders & access" }).click();
      await page.getByRole("heading", { name: "Leaders & access" }).waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      // v4.24 phone dock: This week, Reports, Add, Cells, Menu (board "Home Cell Coordinator · phone").
      await page.locator('nav[aria-label="Home Cell Office menu"]').getByRole("button", { name: "This week" }).click();
      await page.locator(".hcx-week").waitFor();
      await noOverflow("Coordinator dashboard");
      const officeDock=page.locator('nav[aria-label="Home Cell Office menu"]');
      if (process.env.HCC_SHOTS) {
        // v4.24 phone screens for side-by-side review against the design board.
        const dir = process.env.HCC_SHOTS; fs.mkdirSync(dir, { recursive: true });
        const snap = async (n) => { for (const mode of ["light","dark"]) { await page.evaluate((m)=>{document.documentElement.dataset.theme=m;try{localStorage.setItem("vbc-care-theme",m)}catch{}},mode); await page.evaluate(async()=>{await document.fonts.ready;}); await page.waitForTimeout(250); await page.screenshot({path:dir+"/"+n+"-"+mode+".png",fullPage:true}); } };
        await snap("home");
        await officeDock.getByRole("button",{name:"Menu",exact:true}).click(); await page.waitForTimeout(400); await snap("menu"); await page.keyboard.press("Escape");
        await officeDock.getByRole("button",{name:"Add, open quick actions"}).click(); await page.waitForTimeout(400); await snap("actions"); await page.keyboard.press("Escape");
        await officeDock.getByRole("button",{name:"Reports",exact:true}).click(); await page.waitForTimeout(300); await snap("reports"); await page.locator(".hcx-report").first().click(); await page.waitForTimeout(400); await snap("review"); await page.getByRole("button",{name:"Back",exact:true}).first().click();
        await officeDock.getByRole("button",{name:"Cells",exact:true}).click(); await page.waitForTimeout(300); await snap("cells");
        const open = page.locator(".cx-main").getByRole("button",{name:new RegExp(cell.name)}).first();
        if (await open.count()) { await open.click(); await page.locator(".hcx-cell").waitFor({timeout:5000}).catch(()=>{}); await snap("cell"); await page.locator(".hcx-cell").getByRole("button",{name:"Close"}).click(); }
        for (const v of ["placing","sheets","balances","leaders","announce","people","services","photos","activity"]) { await page.goto("about:blank"); await page.goto(origin+"/home-cell#"+v); await page.waitForTimeout(900); await snap(v); }
        await page.goto(origin+"/home-cell"); await page.locator(".hcx-week").waitFor();
      }
      {
        // v4.26 Cell performance + awards (boards "Home Cell performance · phone" and desktop). Mocked route.
        const rowsP=[["c1","Mokola Central","Mokola",14,1,0.81,"81%","34 of 42"],["c2","Bodija North","Bodija",10,2,0.76,"76%","19 of 25"],["c3","Agodi Gardens","Agodi",11,3,0.73,"73%","24 of 33"],
          ["c4","UI Second Gate","Mokola",9,4,0.67,"67%","18 of 27"],["c5","Akobo 2","Akobo",12,5,0.61,"61%","22 of 36"],["c6","Basorun 1","Akobo",8,6,0.58,"58%","14 of 24"]]
          .map(([id,name,area,members,rank,value,label,detail])=>({id:uid(970+rank),name,area,members,rank,value,label,detail}));
        const cats=["services","evangelism","cell","invited","members","ontime"];
        const sc={value:0.81,came:34,possible:42,sessions:12,count:4};
        const perf={period:"month",month:"2026-12",title:"December 2026",from:"2026-12-01",to:"2026-12-31",today:"2026-12-31",
          areas:[{id:area.id,name:"Mokola"},{id:uid(990),name:"Bodija"}],area:null,
          totals:{services:0.64,evangelism:0.31,cell:0.78,invited:23,members:9},before:{services:0.59,evangelism:0.35,cell:0.76,invited:17,members:5},cells:14,
          rankings:Object.fromEntries(cats.map(g=>[g,{ranked:rowsP,notEnough:[{id:uid(988),name:"Akobo 3",area:"Akobo",why:"4 members"}]}])),
          areaRanking:[{id:area.id,name:"Mokola",value:0.68},{id:uid(990),name:"Bodija",value:0.61}],
          awards:[{category:"services",title:"Best church attendance",rule:"% of members at Sun, Tue and Thu services",winners:rowsP.slice(0,3)},
            {category:"evangelism",title:"Best at door-to-door",rule:"% of members who went out",winners:rowsP.slice(3,4)},
            {category:"invited",title:"Invited the most people",rule:"Visitors brought to the cell",winners:[]},
            {category:"cell",title:"Best Home Cell attendance",rule:"% of members at cell meetings",winners:rowsP.slice(1,3)}],
          faithful:[{id:uid(981),name:"Ada Fixture",cell:"Mokola Central",came:16,possible:16},{id:uid(982),name:"Kemi Lawal",cell:"UI Second Gate",came:15,possible:15}],scorecard:null};
        const card={cell:{id:rowsP[0].id,name:"Mokola Central",area:"Mokola",members:14,scores:Object.fromEntries(cats.map(g=>[g,sc])),split:{sunday:0.9,tuesday:0.79,thursday:0.71}},
          ranks:{services:1,evangelism:9,cell:3,invited:2,members:4,ontime:1},months:["07","08","09","10","11","12"].map((m,i)=>({month:"2026-"+m,value:[0.62,0.58,0.66,0.7,0.74,0.81][i]})),
          weeks:["2026-11-08","2026-11-15","2026-11-22","2026-11-29","2026-12-06","2026-12-13","2026-12-20","2026-12-27"],
          grid:[{id:uid(983),name:"Tunde Fixture",row:[1,1,1,1,1,1,1,1],slipping:false},{id:uid(984),name:"Bayo Fixture",row:[1,1,1,0,1,0,0,0],slipping:true}],of:14};
        const perfAsks=[];
        const perfMock=route=>{const u=new URL(route.request().url());perfAsks.push(Object.fromEntries(u.searchParams));return route.fulfill({json:u.searchParams.get("cell")?{...perf,scorecard:card}:perf});};
        await page.route("**/api/home-cell/performance**",perfMock);
        await page.setViewportSize({width:390,height:844});
        await page.goto("about:blank"); await page.goto(origin+"/home-cell#performance");
        await page.locator(".pf-tiles").waitFor();
        assert.equal(await page.locator(".pf-tile").count(),4);
        await page.getByText("↑ 5%").waitFor();
        await page.getByText("↓ 4%").waitFor();
        assert.equal(await page.locator(".pf-tr:visible").count(),5,"phone overview shows the top 5");
        await noOverflow("Cell performance");
        for (const w of [320,369]) { await page.setViewportSize({width:w,height:700}); await noOverflow("Cell performance at "+w); }
        await page.setViewportSize({width:390,height:844});
        await page.getByRole("button",{name:"Door-to-door",exact:true}).click();
        await page.getByRole("button",{name:"Full ranking",exact:true}).click();
        assert.equal(await page.locator(".pf-tr").count(),6);
        await page.getByText("Not enough records · 1").waitFor();
        await page.getByRole("button",{name:"Performance",exact:true}).click();
        await page.getByRole("button",{name:"Year",exact:true}).click();
        await page.locator(".pf-tiles").waitFor();
        assert(perfAsks.some(q=>q.period==="year"),"the period switch asks for the year");
        await page.getByRole("button",{name:/See all winners/}).click();
        await page.getByText("Invited the most people").waitFor();
        await page.getByText("No cell qualifies yet.").waitFor();
        const share=await page.getByRole("link",{name:"Share on WhatsApp"}).getAttribute("href");
        assert.match(share,/^https:\/\/wa\.me\/\?text=/);
        assert.match(decodeURIComponent(share),/Home Cell Awards · December 2026[\s\S]*🥇 Mokola Central \(81%\)[\s\S]*\*Most faithful members\*\nAda Fixture, Kemi Lawal/);
        assert(!decodeURIComponent(share).includes("Invited the most people"),"empty awards are left out of the announcement");
        await noOverflow("Awards");
        if (process.env.PERF_SHOTS) { fs.mkdirSync(process.env.PERF_SHOTS,{recursive:true}); for (const m of ["light","dark"]) { await page.evaluate((x)=>{document.documentElement.dataset.theme=x;try{localStorage.setItem("vbc-care-theme",x)}catch{}},m); await page.waitForTimeout(250); await page.screenshot({path:process.env.PERF_SHOTS+"/awards-"+m+".png",fullPage:true}); } }
        await page.getByRole("button",{name:"Performance",exact:true}).click();
        await page.locator(".pf-tr").first().click();
        await page.locator(".pf-hero").getByText("Mokola Central").waitFor();
        assert(perfAsks.some(q=>q.cell===rowsP[0].id),"the scorecard asks for that cell");
        await page.getByText("1 SLIPPING").waitFor();
        await page.locator(".pf-chart").waitFor();
        await noOverflow("Cell scorecard");
        if (process.env.PERF_SHOTS) for (const m of ["light","dark"]) { await page.evaluate((x)=>{document.documentElement.dataset.theme=x;try{localStorage.setItem("vbc-care-theme",x)}catch{}},m); await page.waitForTimeout(250); await page.screenshot({path:process.env.PERF_SHOTS+"/cell-"+m+".png",fullPage:true}); }
        await page.getByRole("button",{name:"Ranking",exact:true}).click();
        await page.locator(".pf-tiles").waitFor();
        if (process.env.PERF_SHOTS) for (const m of ["light","dark"]) { await page.evaluate((x)=>{document.documentElement.dataset.theme=x;try{localStorage.setItem("vbc-care-theme",x)}catch{}},m); await page.waitForTimeout(250); await page.screenshot({path:process.env.PERF_SHOTS+"/home-"+m+".png",fullPage:true}); }
        await page.setViewportSize({width:1440,height:1000});
        await page.locator(".pf-th").waitFor();
        assert.equal(await page.locator(".pf-tr:visible").count(),6,"PCs show the whole ranking");
        assert.equal(await page.locator(".pf-phone:visible").count(),0);
        await page.locator(".cx-side").getByRole("button",{name:"Cell performance"}).waitFor();
        if (process.env.PERF_SHOTS) for (const m of ["light","dark"]) { await page.evaluate((x)=>{document.documentElement.dataset.theme=x;try{localStorage.setItem("vbc-care-theme",x)}catch{}},m); await page.waitForTimeout(250); await page.screenshot({path:process.env.PERF_SHOTS+"/desk-"+m+".png",fullPage:true}); }
        await page.locator(".pf-tr").first().click();
        await page.locator(".pf-three").waitFor();
        if (process.env.PERF_SHOTS) await page.screenshot({path:process.env.PERF_SHOTS+"/desk-cell.png",fullPage:true});
        await page.getByRole("button",{name:"Ranking",exact:true}).click();
        await page.getByRole("button",{name:/See all winners/}).click();
        await page.locator(".pf-awgrid").waitFor();
        if (process.env.PERF_SHOTS) await page.screenshot({path:process.env.PERF_SHOTS+"/desk-awards.png",fullPage:true});
        await page.evaluate(()=>{document.documentElement.dataset.theme="light";try{localStorage.setItem("vbc-care-theme","light")}catch{}});
        await page.unroute("**/api/home-cell/performance**",perfMock);
        await page.setViewportSize({width:390,height:844});
        await page.goto(origin+"/home-cell"); await page.locator(".hcx-week").waitFor();
        console.log("PASS Cell performance: tiles, ranking by category, period switch, scorecard, awards with WhatsApp announcement, phone and PC layouts");
      }
      {
        // v4.26 the remaining Coordinator phone screens, matched to their boards. Mocked routes with board-like data.
        const shotDir=process.env.HCC2_SHOTS; if(shotDir) fs.mkdirSync(shotDir,{recursive:true});
        const shot=async(n)=>{ if(!shotDir) return; for(const m of ["light","dark"]){ await page.evaluate((x)=>{document.documentElement.dataset.theme=x;try{localStorage.setItem("vbc-care-theme",x)}catch{}},m); await page.waitForTimeout(250); await page.screenshot({path:shotDir+"/"+n+"-"+m+".png",fullPage:true}); } await page.evaluate(()=>{document.documentElement.dataset.theme="light";try{localStorage.setItem("vbc-care-theme","light")}catch{}}); };
        const visit=async(v)=>{ await page.goto("about:blank"); await page.goto(origin+"/home-cell#"+v); };
        const c2={id:uid(951),name:"Mokola Hill",area:"Mokola",landmark:"the water tank"};
        const queue={items:[
          {id:uid(941),member_id:uid(942),name:"Fola Newcomer",address:"Mokola, near the roundabout",phone:"08015550961",contact_paused:false,joined_on:"2026-12-27",source:"official_joining",status:"awaiting",version:1,note:null,friend:"Ada",assigned_cell:null,decided_at:null,current_cells:[],transfer_pending:false},
          {id:uid(943),member_id:uid(944),name:"Ade Example",address:null,phone:"08015550962",contact_paused:false,joined_on:"2026-12-20",source:"official_joining",status:"awaiting",version:1,note:null,friend:null,assigned_cell:null,decided_at:null,current_cells:[],transfer_pending:false}],
          cells:[{id:cell.id,name:"Mokola Central",area:"Mokola",landmark:"the roundabout"},c2,{id:uid(952),name:"Agodi Gardens",area:"Agodi",landmark:null}]};
        const posted=[];
        const qMock=async route=>{ if(route.request().method()==="POST"){posted.push(JSON.parse(route.request().postData()||"{}"));return route.fulfill({json:{item:{status:"assigned"}}});} return route.fulfill({json:queue}); };
        const nMock=route=>route.fulfill({json:{items:[]}});
        await page.route("**/api/home-cell/assignment-queue**",qMock);
        await page.route("**/api/home-cell/assignment-notices**",nMock);
        await visit("placing");
        await page.locator(".hs-card").first().waitFor();
        await page.getByRole("tab",{name:"To place · 2"}).waitFor();
        await page.getByText("ADDRESS NEEDED").waitFor();
        await page.getByRole("radio",{name:/Mokola Central/}).click();
        await page.getByRole("button",{name:"Place in Mokola Central"}).click();
        await page.waitForTimeout(300);
        assert.equal(posted[0]?.cellId,cell.id,"Place sends the chosen cell");
        assert.equal(posted[0]?.decision,"assign");
        await visit("placing"); await page.locator(".hs-card").first().waitFor();
        await noOverflow("New members");
        await shot("placing");
        await page.unroute("**/api/home-cell/assignment-queue**",qMock);

        const bal={threshold:20000,cells:[{cell_id:cell.id,name:"Mokola Central",area:"Mokola",balance:31000,over:11000,alert_since:"2026-12-20",pending_remittances:0,pending_expenses:1}]};
        const ledger={access:"coordinator",threshold:20000,can_confirm:true,can_approve_expenses:true,balance:{opening:0,offerings:30000,dues:2000,expenses_approved:1000,expenses_pending:500,remitted:0,remittances_pending:0,adjustments:0,balance:31000},entries:[],expenses:[{id:uid(953),amount:500,description:"Chairs for the meeting",date:"2026-12-27",state:"pending",review_note:null}],alerts:[]};
        const bMock=route=>route.fulfill({json:bal}), lMock=route=>route.request().method()==="POST"?route.fulfill({json:{ok:true}}):route.fulfill({json:ledger});
        await page.route("**/api/home-cell/balances**",bMock); await page.route("**/api/home-cell/ledger**",lMock);
        await visit("balances");
        await page.locator(".hs-row, .hs-bal").first().waitFor();
        if (await page.locator(".hs-row").count()) { await shot("money-list"); await page.locator(".hs-row").first().click(); }
        await page.getByText("THE CELL IS HOLDING").waitFor();
        await page.getByText(/above the ₦20,000 limit/).waitFor();
        await page.getByRole("button",{name:"Approve",exact:true}).waitFor();
        await noOverflow("Cell money");
        await shot("money");
        await page.getByRole("button",{name:"Record a remittance"}).click();
        await page.getByRole("form",{name:"Record a remittance"}).waitFor();
        await page.unroute("**/api/home-cell/balances**",bMock); await page.unroute("**/api/home-cell/ledger**",lMock);

        const pid=(n)=>uid(960+n);
        const sess=[{id:uid(970),source:"meeting",cell_id:cell.id,kind:"home_cell",date:"2026-12-06",status:"held",report_status:"approved"},{id:uid(971),source:"service",cell_id:cell.id,kind:"sunday",date:"2026-12-13",status:"held",report_status:""}];
        const people=[["Bayo Fixture",0],["Chika Fixture",1],["Dayo Ojo",2],["Ada Fixture",2]].map(([n,c],i)=>({id:pid(i),name:n,cell_id:cell.id,phone:null,joined_at:"2026-01-01",left_at:null,active:true}));
        const att={scope:"all",from:"2026-10-01",to:"2026-12-31",cells:[{id:cell.id,name:"Mokola Central",area_id:area.id,area:"Mokola"}],sessions:sess,
          marks:[[sess[0].id,pid(0),"absent"],[sess[1].id,pid(0),"present"],[sess[0].id,pid(1),"absent"],[sess[1].id,pid(1),"absent"],[sess[0].id,pid(2),"present"],[sess[1].id,pid(2),"present"],[sess[0].id,pid(3),"present"],[sess[1].id,pid(3),"present"]],members:people};
        for (const [k,d] of [["tuesday","2026-12-15"],["thursday","2026-12-17"],["sunday","2026-12-20"],["sunday","2026-12-27"]].entries()) {
          const x={id:uid(1000+k),source:"service",cell_id:cell.id,kind:d[0],date:d[1],status:"held",report_status:""};
          att.sessions.push(x); for (const n of [0,2,3]) att.marks.push([x.id,pid(n),"present"]);
        }
        att.members[3].name="OLUJIMI LONGSURNAME OGUNBOWALE";
        const aMock=route=>route.fulfill({json:att});
        await page.route("**/api/home-cell/attendance-report**",aMock);
        await visit("sheets");
        await page.getByText("Lowest first").waitFor();
        assert.match(await page.locator(".hs-row").first().innerText(),/Chika Fixture[\s\S]*0%/);
        assert(await page.locator('a[aria-label="Download Excel"]').getAttribute("href").then(h=>h.includes("format=xlsx")),"the top bar downloads Excel");
        await page.getByRole("button",{name:"Sort"}).click();
        await page.getByText("Highest first").waitFor();
        await noOverflow("Attendance");
        await shot("sheets");
        await page.locator(".hs-more > summary").click();
        for (const t of ["Top attendants","Attendance sheet","Session totals","By service"]) {
          await page.locator(".hs-more").getByRole("tab",{name:t}).click();
          await page.waitForTimeout(150);
          await noOverflow("Attendance · "+t);
        }
        await page.locator(".hs-more").getByRole("tab",{name:"Top attendants"}).click();
        await page.locator(".hs-more .ar-rank li").first().waitFor();
        const rk=await page.locator(".hs-more .ar-rank li").first().evaluate(li=>{const n=li.querySelector(".ar-num").getBoundingClientRect(),w=li.querySelector(".ar-who").getBoundingClientRect();return n.top>=w.bottom-1;});
        assert(rk,"Top attendants: the count sits under the name, never on top of it");
        await shot("sheets-top");
        await page.unroute("**/api/home-cell/attendance-report**",aMock);

        const leaders={leaders:[
          {id:uid(980),user_id:uid(981),role:"cell_leader",name:"Tunde Bello",email:"",phone:"+2348035550001",cell_id:cell.id,area_id:area.id,lastSignIn:"2026-12-20T10:00:00Z",suspended:false},
          {id:uid(982),user_id:uid(983),role:"cell_leader",name:"Kemi Lawal",email:"",phone:"+2348035550002",cell_id:cell.id,area_id:area.id,lastSignIn:null,suspended:false},
          {id:uid(984),user_id:uid(985),role:"area_leader",name:"Kola Ade",email:"",phone:"+2348035550003",cell_id:null,area_id:area.id,lastSignIn:"2026-12-21T10:00:00Z",suspended:false}],churchAdmin:true,actorId:uid(999)};
        const ldMock=route=>route.request().method()==="GET"?route.fulfill({json:leaders}):route.fallback();
        const pinMock=route=>route.fulfill({json:{ok:true,pin:"4821"}});
        const dMock=route=>route.fulfill({json:{cells:[cell],areas:[area]}});
        await page.route("**/api/home-cell/leaders",ldMock); await page.route("**/api/home-cell/leaders/pin",pinMock); await page.route("**/api/home-cell/directory",dMock);
        await visit("leaders");
        await page.getByRole("tab",{name:"All · 3"}).waitFor();
        await page.getByRole("tab",{name:"Never signed in · 1"}).waitFor();
        await page.getByText("NEVER SIGNED IN",{exact:true}).waitFor();
        const send=await page.getByRole("link",{name:"Send sign-in"}).first().getAttribute("href");
        assert.match(send,/^https:\/\/wa\.me\/2348035550002\?text=/);
        assert(!decodeURIComponent(send).includes("PIN:"),"Send sign-in never carries a PIN");
        assert.equal(await page.locator('button[aria-label="Add a leader"]').count(),1,"the + sits in the top bar");
        await noOverflow("Leaders");
        await shot("leaders");
        page.once("dialog",d=>d.accept());
        await page.getByRole("button",{name:"New PIN"}).first().click();
        await page.getByRole("dialog").getByText("Sign-in ready").waitFor();
        await page.getByRole("dialog").getByText("Kemi Lawal · Cell Leader").waitFor();
        assert.match(await page.getByRole("link",{name:"Send sign-in on WhatsApp"}).getAttribute("href"),/PIN%3A%204821/);
        await shot("pin-ready");
        await page.getByRole("dialog").getByRole("button",{name:"Done"}).click();
        // v4.26.2: an Area Leader's Security tab offers a PIN only, never a replacement password.
        await page.getByRole("button",{name:"Manage Kola Ade"}).click();
        await page.getByRole("button",{name:"Security & access",exact:true}).click();
        await page.getByRole("button",{name:"Generate / reset 4-digit PIN",exact:true}).waitFor();
        assert.equal(await page.getByRole("button",{name:"Generate replacement password",exact:true}).count(),0,"Area Leaders never get a replacement password");
        await page.keyboard.press("Escape");
        // v4.26.3: Add a leader → Select from Church Members also searches the Home Cell directory, even when
        // the Church Members search is refused for this account.
        const recMock=route=>route.fulfill({status:403,json:{message:"This action needs an authorised account. Ask Church Office to review this link."}});
        const pplMock=route=>route.fulfill({json:{members:[{id:uid(1101),other_names:"Ngozi",surname:"Akarah",phone:"+2348035550111",email:null,status:"new_member"}],guests:[]}});
        await page.route("**/api/reconciliation",recMock); await page.route("**/api/home-cell/people**",pplMock);
        await page.locator('button[aria-label="Add a leader"]').click();
        await page.getByRole("button",{name:"Select from Church Members"}).click();
        await page.getByLabel("Search by name, phone or email").fill("akarah");
        await page.getByRole("button",{name:"Search directory"}).click();
        await page.getByText("Home Cell directory · fills the form, no link").waitFor();
        await page.getByRole("button",{name:/Ngozi Akarah/}).click();
        assert.equal(await page.getByLabel("Full name",{exact:true}).inputValue(),"Ngozi Akarah");
        assert.equal(await page.getByLabel(/Phone/).first().inputValue().then(v=>v.replace(/\D/g,"").slice(-10)),"8035550111");
        await page.unroute("**/api/reconciliation",recMock); await page.unroute("**/api/home-cell/people**",pplMock);
        await page.keyboard.press("Escape");
        await page.unroute("**/api/home-cell/leaders",ldMock); await page.unroute("**/api/home-cell/leaders/pin",pinMock); await page.unroute("**/api/home-cell/directory",dMock);

        const svc={access:"coordinator",today:"2026-12-31",dates:[{kind:"sunday",date:"2026-12-27"},{kind:"sunday",date:"2026-12-20"},{kind:"tuesday",date:"2026-12-29"}],
          sessions:[{id:uid(990),kind:"sunday",date:"2026-12-27",status:"held",note:null,version:1,marks:{[pid(3)]:"present"}}],members:people.slice(1).map(p=>({id:p.id,name:p.name,current:true}))};
        const sv=[]; const sMock=async route=>{ if(route.request().method()==="POST"){sv.push(JSON.parse(route.request().postData()||"{}"));return route.fulfill({json:{ok:true}});} return route.fulfill({json:svc}); };
        await page.route("**/api/home-cell/services**",sMock);
        await visit("services");
        await page.getByRole("radio",{name:"Sunday service"}).waitFor();
        await page.getByText("1 came").waitFor().catch(()=>{});
        await page.getByRole("button",{name:"Everyone came"}).click();
        await page.getByRole("button",{name:/^Save/}).click();
        await page.waitForTimeout(300);
        assert.equal(Object.values(sv[0]?.marks||{}).filter(v=>v==="present").length,2,"Everyone came marks the unmarked members");
        await noOverflow("Church services");
        await shot("services");
        await page.unroute("**/api/home-cell/services**",sMock);

        await visit("announce"); await page.getByRole("tab",{name:"Announcement"}).waitFor(); await noOverflow("Tell the leaders"); await shot("announce");
        await visit("photos"); await page.getByRole("tab",{name:/This week/}).waitFor(); await noOverflow("Photos"); await shot("photos");
        await visit("reports"); await page.getByRole("button",{name:/Monthly area reports/}).click(); await page.locator(".hs-figs").waitFor({timeout:8000}).catch(()=>{}); await page.locator(".ft-bar h1").getByText("Monthly report").waitFor(); await noOverflow("Monthly report"); await shot("monthly");
        await visit("cells");
        const openCell=page.locator(".cx-main").getByRole("button",{name:new RegExp(cell.name)}).first();
        await openCell.waitFor(); await openCell.click(); await page.locator(".hcx-cell").waitFor();
        await page.getByRole("button",{name:"Edit this cell"}).click(); await page.locator(".hs-edit").waitFor();
        await page.getByRole("radio",{name:"Sun"}).waitFor(); assert.equal(await page.getByRole("radio",{name:"Sun"}).getAttribute("aria-checked"),"true","the cell's meeting day is selected");
        await page.getByRole("button",{name:"Use where I am now"}).waitFor(); await noOverflow("Edit cell"); await shot("editcell"); await page.keyboard.press("Escape");
        await page.unroute("**/api/home-cell/assignment-notices**",nMock);
        await page.setViewportSize({width:390,height:844});
        await page.goto(origin+"/home-cell"); await page.locator(".hcx-week").waitFor();
        console.log("PASS Coordinator phone screens: New members, Cell money, Attendance, Leaders & PINs, Services, Tell the leaders, Photos, Monthly report, Edit cell");
      }
      await officeDock.getByRole("button",{name:"Menu",exact:true}).click();
      await page.locator("dialog[open]").getByRole("button",{name:"People",exact:true}).click();
      await page.getByLabel("Search members",{exact:true}).waitFor();
      for(const width of [320,369,390,430]){
        await page.setViewportSize({width,height:592});
        await noOverflow("Coordinator People at "+width);
        const clipped=await page.locator(".cx-main .cx-tabs button,.cx-member-tools>*,.cx-phone-select").evaluateAll(nodes=>nodes.filter(e=>{
          const box=e.getBoundingClientRect();
          return !box.width || box.left<0 || box.right>innerWidth+1 || (e.tagName==="BUTTON" && e.scrollWidth>e.clientWidth+1);
        }).length);
        assert.equal(clipped,0,"All People controls fit at "+width);
      }
      await page.getByLabel("Filter members by area or attendance").selectOption(area.id);
      await page.getByRole("tab",{name:"Verification",exact:true}).click();
      await page.getByText("19 of 22 verified").waitFor();
      await verifyLayout("progress",".mv-progress :is(input,select,button)");
      await page.getByLabel("Filter verification").selectOption("stopped");
      assert.equal(await page.locator(".mv-progress article").count(),1);
      assert.equal(await page.evaluate(async()=> (await fetch("/api/home-cell/member-verification?action=list")).status),403);
      assert.equal(await page.getByRole("tab",{name:"Data review"}).count(),0);
      await officeDock.getByRole("button",{name:"Menu",exact:true}).click();
      await page.locator("dialog[open]").getByRole("button",{name:"Data review",exact:true}).click();
      const centre=page.locator(".ir");
      await centre.getByText("Review decisions completed").waitFor();
      assert.equal(new URL(page.url()).hash,"#data-review");
      assert.equal(await page.locator(".cx-people-tabs").count(),0);
      await centre.getByRole("button",{name:/Verification progress/}).click();
      await page.getByText("19 of 22 verified").waitFor();
      assert.equal(new URL(page.url()).hash,"#people");
      await page.setViewportSize({width:1440,height:900});
      await reviewLink.click();
      await centre.getByText("Review decisions completed").waitFor();
      assert.equal(await reviewLink.getAttribute("aria-current"),"page");
      console.log("PASS Standalone Data review via sidebar and mobile Actions; People retains Verification");
      await verifyLayout("review-centre",".ir :is(input,select,button):visible");
      await centre.getByRole("button",{name:/Attendance/}).click();
      await centre.getByRole("button",{name:/Example Person/}).click();
      await centre.getByRole("combobox",{name:"Decision",exact:true}).selectOption("mark");
      await centre.getByLabel("Verified attendance").selectOption("present");
      await centre.getByLabel(/Reason or evidence/).fill("Matched paper register");
      await verifyLayout("review-attendance",".ir :is(input,select,button,textarea):visible");
      await centre.getByRole("button",{name:"Check decision"}).click();
      await centre.getByRole("button",{name:"Change decision"}).click();
      assert.equal(await centre.getByLabel("Verified attendance").inputValue(),"present");
      await centre.getByRole("button",{name:"Check decision"}).click();
      await centre.getByRole("button",{name:"Confirm and save"}).click();
      await centre.getByText("Saved to review history.").waitFor();
      assert.equal(reviewWrites.length,1);
      assert.equal(reviewWrites[0].p_data.reason,"Matched paper register");
      assert.equal(reviewWrites[0].p_data.value,"present");
      assert.equal(reviewWrites[0].p_data.revision,2);
      await centre.getByRole("button",{name:"All reviews"}).click();
      await centre.getByRole("button",{name:/Financial review/}).click();
      await centre.getByRole("button",{name:/Test North/}).click();
      await centre.getByRole("combobox",{name:"Decision",exact:true}).selectOption("reconcile");
      await centre.getByLabel(/Verified retained/).fill("14750");
      await centre.getByLabel(/Treasurer/).fill("TEST-1");
      await verifyLayout("review-money",".ir :is(input,select,button,textarea):visible");
      console.log("PASS Coordinator review: narrow light/dark, attendance preview, confirmation, protected route and financial review");
      await officeDock.getByRole("button",{name:"Menu",exact:true}).click();
      await page.locator("dialog[open]").getByRole("button",{name:"People",exact:true}).click();
      await page.getByRole("tab",{name:"Members",exact:true}).click();
      console.log("PASS coordinator progress filters and read-only scope");
      await page.setViewportSize({width:390,height:844});
      await officeDock.getByRole("button",{name:"This week",exact:true}).click();
      console.log("PASS coordinator People controls at 320, 369, 390 and 430px");

      await page.locator('nav[aria-label="Home Cell Office menu"]').getByRole("button", { name: "Menu", exact: true }).click();
      await page.locator("dialog[open]").getByRole("button", { name: "Money", exact: true }).click();
      await page.getByRole("heading", { name: "Money" }).waitFor();
      await noOverflow("Coordinator money");
      await page.goto(origin + "/home-cell?full=1");
      await page.locator(".hc-app").waitFor();
      console.log("PASS v4.14 coordinator app: dashboard, monthly report approval, announcement + WhatsApp, directions, all sections, phone layout, classic office kept");
      // v4.17 new members to place (official joining -> coordinator queue)
      {
        lf.scope = "all";
        const qItems = [
          { id: uid(951), member_id: uid(961), name: "Fictional Newcomer", address: null, phone: "+2348015550961", contact_paused: false, joined_on: today, source: "official_joining", status: "awaiting", version: 1, note: null, friend: "Fictional Friend", assigned_cell: null, decided_at: null, current_cells: [], transfer_pending: false },
          { id: uid(952), member_id: uid(962), name: "Fictional Settled", address: "4 Fixture Lane, Mokola", phone: null, contact_paused: true, joined_on: today, source: "official_joining", status: "awaiting", version: 2, note: null, friend: null, assigned_cell: null, decided_at: null, current_cells: [{ id: cellB.id, name: "Bodija North", area: "Fixture Area" }], transfer_pending: false },
        ];
        // Manual WhatsApp to the Cell Leader and Area Leader
        const notices = [
          { id: uid(980), queue_id: uid(951), role: "cell_leader", status: "to_send", created_at: today, decided_at: null, skip_reason: null, recipient: "Grace Ojo", recipient_phone: "+2348035550001", still_leader: true, member: "Fictional Newcomer", member_phone: "+2348015550961", address: "9 Fixture Road", joined_on: today, cell: cell.name, area: area.name },
          { id: uid(981), queue_id: uid(951), role: "area_leader", status: "to_send", created_at: today, decided_at: null, skip_reason: null, recipient: "Ngozi Area", recipient_phone: "+2348035550002", still_leader: false, member: "Fictional Newcomer", member_phone: "+2348015550961", address: "9 Fixture Road", joined_on: today, cell: cell.name, area: area.name },
        ];
        const nPosts = [];
        await page.route("**/api/home-cell/assignment-notices**", async (route) => {
          if (route.request().method() === "POST") { const b = route.request().postDataJSON(); nPosts.push(b); notices.find((x) => x.id === b.id).status = b.status; return route.fulfill({ json: { ok: true } }); }
          const done = route.request().url().includes("status=done");
          return route.fulfill({ json: { items: notices.filter((x) => (x.status === "to_send") !== done), status: done ? "done" : "to_send" } });
        });
        const qPosts = [];
        await page.route("**/api/home-cell/assignment-queue**", async (route) => {
          if (route.request().method() === "POST") {
            const b = route.request().postDataJSON();
            qPosts.push(b);
            const it = qItems.find((x) => x.id === b.id);
            if (b.decision === "address") { it.address = b.text; it.version++; return route.fulfill({ json: { ok: true, item: { ...it, status: "awaiting" } } }); }
            if (b.decision === "assign" && !b.cellId) return route.fulfill({ status: 400, json: { message: "Choose a Home Cell." } });
            it.status = b.decision === "keep" ? "kept_existing" : "assigned";
            return route.fulfill({ json: { ok: true, item: { ...it } } });
          }
          const done = route.request().url().includes("status=done");
          return route.fulfill({ json: { items: qItems.filter((x) => (x.status === "awaiting") !== done), cells: [{ id: cell.id, name: cell.name, area: "Fixture Area", landmark: "Mango tree" }, { id: cellB.id, name: "Bodija North", area: "Fixture Area" }], status: done ? "done" : "open" } });
        });
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.goto(origin + "/home-cell");
        await page.locator(".cx-side").getByRole("button", { name: "New members to place" }).click();
        await page.getByRole("heading", { name: /New members to place/i }).waitFor();
        await page.getByText("Address needed").waitFor();
        assert(await page.getByText("Contact paused").count(), "Paused contact shown, phone hidden");
        await page.getByText(/Already in Bodija North/).waitFor();
        await shot("17a-placing-queue", [[390, 844], [360, 780], [834, 1112], [1440, 900]]);
        const newcomer = page.locator(".aq-item").filter({ hasText: "Fictional Newcomer" });
        assert(await newcomer.getByRole("button", { name: "Place in this Home Cell" }).isDisabled(), "Cannot place without choosing a cell");
        await newcomer.getByLabel("Where do they live?").fill("9 Fixture Road, near the market");
        await newcomer.getByLabel("Choose their Home Cell").selectOption(cell.id);
        await newcomer.getByRole("button", { name: "Save address" }).click();
        await page.getByText(/Address saved for Fictional Newcomer/).waitFor();
        assert.equal(await page.locator(".aq-item").filter({ hasText: "Fictional Newcomer" }).getByLabel("Choose their Home Cell").inputValue(), cell.id, "Chosen cell kept after saving the address");
        await page.locator(".aq-item").filter({ hasText: "Fictional Newcomer" }).getByRole("button", { name: "Place in this Home Cell" }).click();
        await page.getByText(new RegExp("Fictional Newcomer placed in " + cell.name)).waitFor();
        assert(qPosts.some((x) => x.decision === "assign" && x.cellId === cell.id && x.version === 2), "Assignment sends the chosen cell and current version");
        await page.getByRole("link",{name:"Call leader",exact:true}).waitFor();
        await page.getByRole("tab",{name:/To place/}).click();
        const settled = page.locator(".aq-item").filter({ hasText: "Fictional Settled" });
        assert(await settled.getByRole("button", { name: "Send move for review" }).isDisabled(), "A move needs a cell and a reason");
        await settled.getByRole("button", { name: "Keep Bodija North" }).click();
        await page.getByText("Fictional Settled stays in their current Home Cell.").waitFor();
        await page.getByText("Nobody is waiting for a Home Cell right now.").waitFor();
        await page.getByRole("tab", { name: "Already decided" }).click();
        await page.getByText("Kept in existing cell").waitFor();
        await page.getByRole("tab", { name: "Tell the leaders" }).click();
        const wa = page.getByRole("link", { name: "Open WhatsApp (you send it)" });
        await wa.waitFor();
        const href = await wa.getAttribute("href");
        assert(href.startsWith("https://wa.me/2348035550001?text=") && decodeURIComponent(href).includes("Fictional Newcomer") && decodeURIComponent(href).includes("Please welcome them"), "Message prepared for the Cell Leader as a wa.me link");
        assert.equal(await wa.count(), 1, "No WhatsApp link for a leader who lost the role");
        await page.getByText("They no longer lead this cell or area").waitFor();
        await shot("17k-tell-leaders", [[390, 844], [1440, 900]]);
        await page.getByRole("button", { name: "I sent it" }).first().click();
        await page.getByText("Marked as sent to Grace Ojo.").waitFor();
        assert(nPosts.some((x) => x.id === uid(980) && x.status === "sent_manually"), "Coordinator marks the manual message as sent");
        await page.unroute("**/api/home-cell/assignment-notices**");
        await page.setViewportSize({ width: 360, height: 780 });
        await noOverflow("New members to place");
        await page.unroute("**/api/home-cell/assignment-queue**");
        // Church services: door-to-door date set by the Coordinator
        const datePosts = [];
        await page.route("**/api/home-cell/service-dates**", async (route) => {
          if (route.request().method() === "POST") { datePosts.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true } }); }
          return route.fulfill({ json: { overrides: datePosts.filter((x) => x.action !== "remove").map((x) => ({ kind: x.kind, service_date: x.date, cancelled: x.action === "cancel", replaces_date: null, note: x.note || null })), calendar: [] } });
        });
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.locator(".cx-side").getByRole("button", { name: "Church services" }).click();
        await page.getByRole("heading", { name: /Church services/i }).waitFor();
        await page.getByText("No door-to-door or one-off dates yet.").waitFor();
        await page.getByLabel("Date", { exact: true }).fill("2026-12-12");
        await page.getByLabel(/^Note/).fill("Bodija estate");
        await page.getByRole("button", { name: "Save date" }).click();
        await page.getByText(/Door-to-door evangelism set for/).first().waitFor();
        assert(datePosts.some((x) => x.action === "add" && x.kind === "door_to_door" && x.date === "2026-12-12"), "Coordinator sets the door-to-door date");
        await shot("17g-service-dates", [[390, 844], [1440, 900]]);
        await page.unroute("**/api/home-cell/service-dates**");
        // Attendance sheets and Top Attendants
        {
          const S = (id, kind, date, status = "held") => ({ id: uid(id), source: kind === "home_cell" ? "meeting" : "service", cell_id: cell.id, kind, date, status, report_status: status });
          const sess = [S(960, "home_cell", "2026-11-01"), S(961, "sunday", "2026-11-01"), S(962, "tuesday", "2026-11-03"), S(963, "thursday", "2026-11-05"), S(964, "home_cell", "2026-11-08", "not_held")];
          const mem = people.map((p) => ({ id: p.id, name: p.other_names + " " + p.surname, cell_id: cell.id, phone: p.phone, joined_at: "2026-01-01T00:00:00Z", left_at: null, active: true }));
          const marks = [[uid(960), people[0].id, "present"], [uid(961), people[0].id, "present"], [uid(962), people[0].id, "absent"], [uid(963), people[0].id, "present"], [uid(961), people[1].id, "present"]];
          const repUrls = [];
          await page.route("**/api/home-cell/attendance-report**", (route) => { repUrls.push(route.request().url()); return route.fulfill({ json: { scope: "all", from: "2026-11-01", to: "2026-11-30", cells: [{ id: cell.id, name: cell.name, area_id: area.id, area: area.name }], sessions: sess, marks, members: mem } }); });
          await page.setViewportSize({ width: 1440, height: 1000 });
          await page.locator(".cx-side").getByRole("button", { name: "Attendance sheets" }).click();
          await page.getByRole("heading", { name: /Attendance sheets/i }).waitFor();
          const top = page.locator(".ar-rank li").first();
          await top.waitFor();
          assert((await top.innerText()).includes(people[0].other_names), "Top attendant is the person with most recorded attendance");
          assert((await top.innerText()).includes("75%"), "Attendance % is came ÷ recorded");
          await page.getByText(/Not enough records to rank \(2\)/).waitFor();
          assert((await page.locator(".ar-print-head").innerText()).includes("1 not held"), "Not-held week listed but not counted");
          await shot("17h-top-attendants", [[390, 844], [1440, 900]]);
          await page.getByRole("tab", { name: "Attendance sheet" }).click();
          await page.getByRole("region", { name: "Attendance sheet" }).waitFor();
          assert.equal(await page.locator(".ar-table td.nr").count() > 0, true, "Unrecorded cells shown as not recorded");
          await shot("17i-attendance-sheet", [[390, 844], [1440, 900]]);
          await page.getByLabel("Tuesday midweek service").uncheck();
          await page.getByRole("button", { name: "Show", exact: true }).click();
          await page.waitForFunction(() => true);
          await page.waitForTimeout(300);
          assert(repUrls.at(-1).includes("kinds=") && !repUrls.at(-1).includes("tuesday"), "Service filter is sent to the server");
          const xl = await page.getByRole("link", { name: "Download Excel" }).getAttribute("href");
          assert(xl.includes("format=xlsx") && !xl.includes("tuesday"), "Excel download uses the same filters");
          await page.setViewportSize({ width: 360, height: 780 });
          await noOverflow("Attendance sheets");
          await page.unroute("**/api/home-cell/attendance-report**");
          console.log("PASS v4.17 attendance sheets: Top Attendants with minimum records, % = came ÷ recorded, not-held excluded, not recorded shown, service filter and Excel link share filters, 360px fit");
        }
        // Balances, remittances and the ₦20,000 alert
        {
          const led = { access: "coordinator", threshold: 20000, can_confirm: true, can_approve_expenses: true,
            balance: { opening: 0, offerings: 30000, dues: 2000, expenses_approved: 1000, expenses_pending: 500, remitted: 0, remittances_pending: 5000, adjustments: 0, balance: 31000 },
            entries: [{ id: uid(970), kind: "remittance", amount: 5000, direction: -1, entry_date: today, status: "submitted", method: "cash", reference: null, receiving_officer: "Fictional Treasurer", note: null, reverses: null, created_at: today + "T10:00:00Z", decided_at: null, decision_note: null, reversed: false }],
            expenses: [{ id: uid(971), amount: 500, description: "Fixture refreshments", date: today, state: "pending", review_note: null }], alerts: [{ id: uid(972), opened_at: today + "T09:00:00Z", closed_at: null, max_balance: 31000, last_balance: 31000 }] };
          const ledPosts = [];
          await page.route("**/api/home-cell/balances", (route) => route.fulfill({ json: { threshold: 20000, cells: [{ cell_id: cell.id, name: cell.name, area: area.name, balance: led.balance.balance, over: led.balance.balance > 20000 ? led.balance.balance - 20000 : null, alert_since: today, pending_remittances: led.entries.filter((e) => e.status === "submitted").length, pending_expenses: 1 }] } }));
          await page.route("**/api/home-cell/ledger**", async (route) => {
            if (route.request().method() === "POST") {
              const b = route.request().postDataJSON(); ledPosts.push(b);
              if (b.action === "remittance_confirm") { const e = led.entries.find((x) => x.id === b.id); e.status = "confirmed"; led.balance.remitted += e.amount; led.balance.remittances_pending -= e.amount; led.balance.balance -= e.amount; }
              if (b.action === "remittance_submit") { led.entries.unshift({ id: uid(973), kind: "remittance", amount: Number(b.amount), direction: -1, entry_date: b.date, status: "submitted", method: b.method, reference: b.reference || null, receiving_officer: b.receiving_officer, note: null, reverses: null, created_at: today + "T11:00:00Z", decided_at: null, decision_note: null, reversed: false }); led.balance.remittances_pending += Number(b.amount); }
              return route.fulfill({ json: { ok: true, result: {} } });
            }
            return route.fulfill({ json: led });
          });
          await page.setViewportSize({ width: 1440, height: 1000 });
          await page.locator(".cx-side").getByRole("button", { name: "Overview" }).click();
          await page.getByRole("button", { name: /1 Home Cell holds over ₦20,000/ }).click();
          await page.getByRole("heading", { name: /Balances & remittances/i }).waitFor();
          await page.getByRole("button", { name: new RegExp(cell.name + ".*₦11,000 over") }).click();
          await page.getByText("Money the cell is holding").waitFor();
          await page.getByText(/Above ₦20,000 by ₦11,000/).waitFor();
          await shot("17j-cell-balance", [[390, 844], [1440, 900]]);
          await page.getByRole("button", { name: "Money received — confirm" }).click();
          await page.getByText("Remittance of ₦5,000 confirmed.").waitFor();
          assert(ledPosts.some((x) => x.action === "remittance_confirm" && x.id === uid(970)), "Coordinator confirms a remittance");
          const rf = page.getByRole("form", { name: "Record a remittance" });
          assert(await rf.getByRole("button", { name: "Send for confirmation" }).isDisabled(), "Remittance needs amount, method and receiver");
          await rf.getByLabel(/Amount/).fill("25000");
          await rf.getByLabel("How").selectOption("bank_transfer");
          await rf.getByLabel("Received by").fill("Fictional Treasurer");
          await rf.getByRole("button", { name: "Send for confirmation" }).click();
          await page.getByText(/Remittance of ₦25,000 sent for confirmation/).waitFor();
          const sub = ledPosts.find((x) => x.action === "remittance_submit");
          assert(sub && /^[0-9a-f-]{36}$/.test(sub.request_id) && sub.amount === "25000", "Remittance carries a request key for safe retries");
          await page.setViewportSize({ width: 360, height: 780 });
          await noOverflow("Cell balance");
          await page.unroute("**/api/home-cell/balances");
          await page.unroute("**/api/home-cell/ledger**");
          console.log("PASS v4.17 balances: ₦20,000 alert on Overview, amount over shown, confirm remittance, submit with request key, 360px fit");
        }
        lf.scope = "";
        console.log("PASS v4.17 new members to place: address needed, contact paused, address kept with chosen cell, assign with version, keep existing cell, move needs reason, history tab, 360px fit");
      }
      await page.unroute("**/api/home-cell/extras?*");
      await page.unroute("**/api/home-cell/area-reports");
      await page.unroute("**/api/home-cell/directions");
      await page.unroute("**/api/home-cell/photos**");
      cell.address = "Fixture address";
    }

    leaderRoles = null;
    await page.unroute("**/api/home-cell/workspace**");
    await page.unroute("**/api/home-cell/people?*");
    await page.route("**/api/home-cell/workspace?*", (route) => route.fulfill({ json: fixture }));
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  fixture.churchAdmin = true;
  fixture.manager = true;
  fixture.assignments = [];

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/home-cell?full=1");
  await page.locator(".hc-menu").click();
  assert(await page.locator(".hc-sidebar").isVisible());
  await page
    .getByRole("navigation", { name: "Home Cell Office", exact: true })
    .getByRole("link", { name: "Weekly Reports", exact: true })
    .click();
  await page.waitForURL("**/home-cell/reports*");
  console.log("PASS mobile menu navigation");
  // v4.14.3: classic addresses open the same screen inside the Coordinator layout, with the same tested form.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(origin + "/home-cell/visitors");
  await page.getByRole("heading", { name: "Register a visitor" }).waitFor();
  await page.locator(".cx-app .hc-embedded input[name=\"other_names\"]").waitFor();
  assert.equal(await page.locator(".hc-sidebar").count(), 0, "No second sidebar inside the Coordinator layout");
  assert.equal(await page.locator(".hc-hero").count(), 0, "No classic banner inside the Coordinator layout");
  await shot("v4143-visitors", [[1440, 1000], [390, 844]]);
  await page.locator(".cx-side").getByRole("button", { name: "Overview" }).click();
  await page.getByRole("button", { name: /Add new/ }).click();
  await page.locator(".cx-sheet").getByRole("button", { name: /Record money/ }).click();
  await page.getByRole("heading", { name: "Record money" }).waitFor();
  assert(page.url().includes("/home-cell/visitors"), "Record money opens inside the same layout without leaving the page");
  await page.locator(".cx-side").getByRole("button", { name: "Take attendance" }).click();
  await page.getByRole("heading", { name: "Take attendance" }).waitFor();
  await shot("v4143-attendance", [[1440, 1000]]);
  await page.locator(".cx-side").getByRole("button", { name: "Overview" }).click();
  await shot("v4143-dashboard-wide", [[1680, 1050]]);
  await page.locator(".cx-side").getByRole("button", { name: "Reports", exact: true }).click();
  await shot("v4143-reports", [[1440, 1000]]);
  await page.locator(".cx-side").getByRole("button", { name: "Money", exact: true }).click();
  await shot("v4143-money", [[1440, 1000]]);
  await page.locator(".cx-side").getByRole("button", { name: "Take attendance" }).click();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Embedded attendance fits the screen");
  console.log("PASS v4.14.3 one layout: classic addresses and Add new open attendance, money and visitors inside the Coordinator app");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/home-cell/visitors?full=1");
  const first = page.locator('input[name="other_names"]'),
    last = page.locator('input[name="surname"]'),
    notes = page.locator('textarea[name="notes"]').first();
  await first.fill("Unsaved visitor");
  await page.getByLabel("Birthday month", { exact: true }).selectOption("06");
  await page.getByLabel("Birthday day", { exact: true }).selectOption("30");
  await page.getByLabel("Wedding anniversary month", { exact: true }).selectOption("12");
  await page.getByLabel("Wedding anniversary day", { exact: true }).selectOption("28");
  await last.fill("Keep surname");
  await notes.fill("Preserve these notes");
  await page.locator('input[name="email_opt_in"]').uncheck();
  await page
    .getByLabel("From date (DD/MM/YYYY)", { exact: true })
    .fill("01/10/2");
  assert.equal(await first.inputValue(), "Unsaved visitor");
  await page.getByRole("button", { name: "Apply dates", exact: true }).click();
  assert.equal(await first.inputValue(), "Unsaved visitor");
  await page
    .getByLabel("From date (DD/MM/YYYY)", { exact: true })
    .fill("01102025");
  assert.equal(await page.getByLabel("From date (DD/MM/YYYY)", { exact: true }).inputValue(), "01/10/2025");
  await page.getByRole("button", { name: "Apply dates", exact: true }).click();
  await page.waitForTimeout(500);
  assert.equal(await first.inputValue(), "Unsaved visitor");
  assert.equal(await notes.inputValue(), "Preserve these notes");
  assert(!(await page.locator('input[name="email_opt_in"]').isChecked()));
  await page.locator(".hc-filters select").first().selectOption(area.id);
  await page.waitForTimeout(500);
  assert.equal(await last.inputValue(), "Keep surname");
  assert.equal(await page.getByLabel("Birthday day", { exact: true }).inputValue(), "30");
  assert.equal(await page.getByLabel("Wedding anniversary day", { exact: true }).inputValue(), "28");
  console.log(
    "PASS visitor details and opt-outs survive date application and area changes",
  );
  // Real leadership routes with local fixture auth; no native confirm dialogs.
  users.set("known.leader@example.test", {
    id: "00000000-0000-4000-8000-000000000099",
    email: "known.leader@example.test",
    active: true,
    role: "editor",
    user_metadata: { full_name: "Known Leader" },
  });
  await page.goto(origin + "/home-cell/leaders?full=1");
  await page.route("**/api/home-cell/leaders**", async (route) =>
    route.continue({ headers: { ...route.request().headers(), origin } }),
  );
  await page.getByRole("button", { name: "Add leader", exact: false }).click();
  await page.getByRole("button", { name: "Continue to role" }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Enter an email address, phone number" })
    .waitFor();
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page
    .getByLabel("Email", { exact: true })
    .fill("known.leader@example.test");
  await page.getByLabel("Full name", { exact: true }).fill("Known Leader");
  await page.getByRole("button", { name: "Continue to role" }).click();
  await page.getByLabel("Area", { exact: true }).selectOption(area.id);
  await page.getByLabel("Home cell", { exact: true }).selectOption(cell.id);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  assert.equal(
    await page.getByLabel("Email", { exact: true }).inputValue(),
    "known.leader@example.test",
  );
  await page.getByRole("button", { name: "Continue to role" }).click();
  await page
    .getByRole("button", { name: "Create / assign leader", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Use existing account", exact: true })
    .click();
  // v4.9+: Cell Leader assignments end with the "generate a PIN" reminder.
  await page
    .getByRole("status")
    .filter({ hasText: "Leadership saved" })
    .waitFor();
  assert.equal(existingLeaderWrites.length, 1);
  assert.equal(
    existingLeaderWrites[0].p_data.user_id,
    "00000000-0000-4000-8000-000000000099",
  );
  assert.equal(inviteCalls, 0);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("button", { name: "Manage Known Leader", exact: true })
    .click();
  await page.getByRole("button", { name: "Reassign", exact: true }).click();
  // v4.26.2: Area Leaders get PINs, so the password hand-over below is exercised on a Coordinator.
  await page
    .getByLabel("Leadership role", { exact: true })
    .selectOption("coordinator");
  const reArea = page.getByLabel("Area", { exact: true });
  if (await reArea.count()) await reArea.selectOption(area.id);
  await page
    .getByLabel("Reason for this change")
    .fill("Reassign after leadership review");
  await page.route(
    "**/api/home-cell/leaders/action",
    (route) =>
      route.fulfill({ status: 409, json: { message: "HCO_SCOPE_DENIED" } }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "Save reassignment" }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "cannot assign leadership outside" })
    .waitFor();
  if (process.env.HCO_SCREENSHOT_DIR)
    await page.screenshot({
      path: process.env.HCO_SCREENSHOT_DIR + "/leadership-error-popup.png",
    });
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  assert.equal(
    await page.getByLabel("Reason for this change").inputValue(),
    "Reassign after leadership review",
  );
  if (process.env.HCO_SCREENSHOT_DIR)
    await page.screenshot({
      path: process.env.HCO_SCREENSHOT_DIR + "/leadership-reassign-dialog.png",
    });
  for (const globalTheme of ["dark","light"]) for (const hcDark of [false,true]) {
    await page.evaluate(({globalTheme,hcDark})=>{document.documentElement.dataset.theme=globalTheme;document.querySelector('.hc-app').classList.toggle('hc-dark',hcDark)},{globalTheme,hcDark});
    const colours=await page.locator('dialog.la-dialog[open]').evaluate(d=>({bg:getComputedStyle(d).backgroundColor,head:getComputedStyle(d.querySelector('header')).backgroundColor,title:getComputedStyle(d.querySelector('h2')).color,ink:getComputedStyle(d).getPropertyValue('--hc-ink').trim()}));
    assert.equal(colours.bg,colours.head,'Header and dialog use same Home Cell surface');
    assert.notEqual(colours.title,colours.bg,'Dialog heading never disappears into its surface');
    for(const width of [1440,390]) {
      await page.setViewportSize({width,height:844});
      assert(await page.getByRole('button',{name:'Save reassignment'}).evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}));
      if(process.env.HCO_SCREENSHOT_DIR)await page.screenshot({path:process.env.HCO_SCREENSHOT_DIR+`/reassignment-global-${globalTheme}-hc-${hcDark}-${width}.png`});
    }
  }
  await page.evaluate(()=>{document.querySelector('.hc-app').classList.add('hc-dark');document.documentElement.dataset.theme='dark'});
  await page.setViewportSize({width:1440,height:1000});
  await page.getByRole("button", { name: "Save reassignment" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "leadership change" })
    .waitFor();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("button", { name: "Manage Known Leader", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Security & access", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Generate replacement password", exact: true })
    .click();
  await page
    .getByLabel("Reason for this change")
    .fill("Original password was not saved");
  await page.getByRole("checkbox").check();
  await page
    .getByRole("button", { name: "Generate temporary password", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Login details are ready" })
    .waitFor();
  if (process.env.HCO_SCREENSHOT_DIR)
    await page.screenshot({
      path:
        process.env.HCO_SCREENSHOT_DIR + "/leadership-password-handover.png",
    });
  assert(
    await page
      .getByRole("button", { name: "Done, return to accounts" })
      .isDisabled(),
  );
  const replacement = await page
    .getByLabel("Temporary password", { exact: true })
    .inputValue();
  assert(replacement.length >= 24);
  assert.equal(users.get("known.leader@example.test").password, replacement);
  assert.equal(
    users.get("known.leader@example.test").app_metadata
      .hco_password_change_required,
    true,
  );
  await page.getByRole("button", { name: "Show", exact: true }).click();
  assert.equal(
    await page
      .getByLabel("Temporary password", { exact: true })
      .getAttribute("type"),
    "text",
  );
  await page.keyboard.press("Escape");
  assert(
    await page
      .getByRole("heading", { name: "Login details are ready" })
      .isVisible(),
  );
  const storage = await page.evaluate(() =>
    JSON.stringify({
      local: { ...localStorage },
      session: { ...sessionStorage },
    }),
  );
  assert(!storage.includes(replacement));
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Done, return to accounts" }).click();
  await runHomeCellAccountThemes(page, origin);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const lightToggle = page.getByRole("button", {
    name: "Switch to light mode",
    exact: true,
  });
  if (await lightToggle.count()) await lightToggle.click();
  await page.evaluate(() => {
    document.activeElement instanceof HTMLElement &&
      document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  if (process.env.HCO_SCREENSHOT_DIR)
    await page.screenshot({
      path: process.env.HCO_SCREENSHOT_DIR + "/leadership-accounts-desktop.png",
      fullPage: true,
    });
  await page.setViewportSize({ width: 390, height: 844 });
  if (process.env.HCO_SCREENSHOT_DIR)
    await page.screenshot({
      path: process.env.HCO_SCREENSHOT_DIR + "/leadership-accounts-mobile.png",
      fullPage: true,
    });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await page
    .getByRole("button", { name: "Church directory", exact: true })
    .click();
  await page
    .getByText("Kevin Iwuji Phone number: 07032621020", { exact: false })
    .waitFor();
  await page
    .getByRole("button", { name: "Create / assign login", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Phone number", { exact: true }).inputValue(),
    "+2347032621020",
  );
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.route("**/api/home-cell/contacts**", async (route) =>
    route.continue({ headers: { ...route.request().headers(), origin } }),
  );
  await page.getByRole("button", { name: "Edit details", exact: true }).click();
  await page
    .locator("form")
    .filter({
      has: page.getByRole("button", {
        name: "Save directory details",
        exact: true,
      }),
    })
    .locator("textarea")
    .first()
    .fill("Kevin Iwuji updated 07032621020");
  await page
    .getByRole("button", { name: "Save directory details", exact: true })
    .click();
  await page.getByText("Directory details saved.", { exact: true }).waitFor();
  assert.equal(
    directoryContact.leader_details,
    "Kevin Iwuji updated 07032621020",
  );
  await page.getByRole("button", { name: "Done", exact: true }).click();
  console.log(
    "PASS clean grouped account list, create wizard preserves contact draft, existing-account popup, reassignment, password replacement, handover acknowledgement, no browser password storage, mobile layout and editable source contacts",
  );
  await page.route(
    "**/api/home-cell/audit?*",
    (route) =>
      route.fulfill({
        status: 503,
        json: { message: "Activity history could not load." },
      }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "Activity log", exact: true }).click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Activity history could not load" })
    .waitFor();
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  assert.equal(
    await page.getByText("No recorded history yet.", { exact: true }).count(),
    0,
  );
  await page
    .getByText("Activity log unavailable. Reopen this tab to retry.", {
      exact: true,
    })
    .waitFor();
  console.log(
    "PASS activity failures use a popup and are not presented as an empty audit history",
  );
  await page.goto(origin + "/home-cell/members?full=1");
  await page.route("**/api/home-cell/onboarding**", async (route) =>
    route.continue({ headers: { ...route.request().headers(), origin } }),
  );
  await page.route("**/api/home-cell/transfers", async (route) =>
    route.continue({ headers: { ...route.request().headers(), origin } }),
  );
  const onboarding = page
    .locator("section")
    .filter({
      has: page.getByRole("heading", {
        name: "Add / Assign Home Cell Members",
        exact: true,
      }),
    })
    .last();
  await page
    .getByLabel("Find member by name, phone or email", { exact: true })
    .fill("Existing");
  await page
    .getByRole("button", { name: "Search members", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Select this member", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Preview assignment / import", exact: true })
    .click();
  await onboarding
    .getByText("Transfer approval required. Current cell stays unchanged.", {
      exact: true,
    })
    .waitFor();
  await onboarding.locator('input[type="checkbox"]').nth(1).check();
  await onboarding.locator('input[type="checkbox"]').nth(2).check();
  await onboarding
    .locator("textarea")
    .fill("Member requests a closer fellowship");
  await page
    .getByRole("button", { name: "Save included rows", exact: true })
    .click();
  await onboarding.getByRole("status").waitFor();
  assert.equal(onboardingWrites[0].rows[0].existing_id, onboardingRoster[0].id);
  assert.equal(onboardingWrites[0].request_transfers, true);
  const inbox = page.locator("#member-transfer-inbox");
  await inbox.getByText("Existing Onboard Member", { exact: true }).waitFor();
  await inbox.locator("textarea").fill("Approved nearer fellowship");
  page.once("dialog", (d) => d.accept());
  await inbox
    .getByRole("button", { name: "Approve move", exact: true })
    .click();
  await inbox.getByText("Move approved", { exact: false }).waitFor();
  assert.equal(transferDecisions[0].p_decision, "moved");
  await page
    .getByRole("button", { name: "Add new member", exact: true })
    .click();
  await onboarding.getByLabel("Other names", { exact: true }).fill("Form");
  await onboarding.getByLabel("Surname", { exact: true }).fill("Onboard");
  await onboarding.getByLabel("Phone", { exact: true }).fill("08090011224");
  await onboarding.getByLabel("Email", { exact: true }).fill("form@test.example");
  await onboarding.getByLabel("Occupation", { exact: true }).fill("Physio");
  await onboarding.getByLabel("Residential address", { exact: true }).fill("Flat 3B, 12 Test Road");
  await onboarding.getByLabel("First church visit date", { exact: true }).fill("2025-12-18");
  await onboarding.getByLabel("Birthday month").selectOption("06");
  await onboarding.getByLabel("Birthday day").selectOption("30");
  await onboarding.getByLabel("Wedding anniversary month").selectOption("12");
  await onboarding.getByLabel("Wedding anniversary day").selectOption("28");
  await onboarding.getByLabel("Email updates").uncheck();
  await onboarding.getByLabel("SMS updates").uncheck();
  await page
    .getByRole("button", { name: "Preview assignment / import", exact: true })
    .click();
  await onboarding
    .getByText("Create a new-member record and assign this home cell.", {
      exact: true,
    })
    .waitFor();
  await onboarding.locator('input[type="checkbox"]').last().check();
  await page
    .getByRole("button", { name: "Save included rows", exact: true })
    .click();
  await onboarding.getByRole("status").waitFor();
  assert.equal(onboardingWrites[1].rows[0].phone, "+2348090011224");
  assert.equal(onboardingWrites[1].rows[0].birthday, "06-30");
  assert.equal(onboardingWrites[1].rows[0].anniversary, "12-28");
  assert.equal(onboardingWrites[1].rows[0].email_opt_in, false);
  assert.equal(onboardingWrites[1].rows[0].sms_opt_in, false);
  await page.getByRole("button", { name: "Import CSV", exact: true }).click();
  await onboarding.locator('input[type="file"]').setInputFiles({
    name: "members.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "first,last,phone,email_opt_in,sms_opt_in\nCSV,Onboard,08090011225,false,false\n",
    ),
  });
  await onboarding
    .getByText("members.csv: 1 rows loaded.", { exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Preview assignment / import", exact: true })
    .click();
  await onboarding
    .getByText("Create a new-member record and assign this home cell.", {
      exact: true,
    })
    .waitFor();
  await page.setViewportSize({ width: 390, height: 950 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  if (process.env.HCO_SCREENSHOT_DIR)
    await page.screenshot({
      path: path.join(
        process.env.HCO_SCREENSHOT_DIR,
        "member-onboarding-mobile.png",
      ),
      fullPage: true,
    });
  await onboarding.locator('input[type="checkbox"]').last().check();
  await page
    .getByRole("button", { name: "Save included rows", exact: true })
    .click();
  await onboarding.getByRole("status").waitFor();
  assert.equal(onboardingWrites[2].source, "csv");
  assert.equal(onboardingWrites[2].rows[0].sms_opt_in, false);
  assert.equal(errors.length, 0);
  console.log(
    "PASS existing member reuse, conflict submission, dashboard decision, form onboarding, CSV preview/save and mobile layout",
  );
  // Exercise real route handlers with mocked Supabase auth, never a live project.
  const createdResponse = await request("/api/home-cell/leaders", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      phone: "08031234567",
      full_name: "Phone leader",
      // v4.26: new Cell and Area Leaders get a PIN. Coordinators still get a temporary
      // password, so this exercises the password path.
      role: "coordinator",
      area_id: area.id,
    }),
  });
  assert.equal(createdResponse.status, 200);
  assert.match(createdResponse.headers.get("cache-control"), /no-store/);
  const created = await createdResponse.json();
  assert(created.temporary_password.length >= 24);
  assert.equal(created.login, "+2348031234567");
  assert.equal(inviteCalls, 0);
  const post = async (path, body) =>
    request(path, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const createdUser = [...users.values()].find((u) => u.id === created.user_id);
  assert(!createdUser.phone);
  assert.match(createdUser.email, /@home-cell\.invalid$/);
  assert.equal(phoneUsernames.get("+2348031234567"), created.user_id);
  // Simulate an existing v3.2 native-phone account, with the phone provider disabled.
  const legacy = {
    id: "00000000-0000-4000-8000-000000000077",
    phone: "2347037619850",
    password: "Legacy-password-123!",
    app_metadata: { hco_password_change_required: true },
  };
  users.set("legacy", legacy);
  phoneUsernames.set("+2347037619850", legacy.id);
  const repaired = await post("/api/home-cell/leaders/phone", {
    assignment_id: "legacy-phone-assignment",
    user_id: created.user_id,
    reason: "Repair existing phone account",
  });
  assert.equal(repaired.status, 200);
  assert.equal(legacy.id, "00000000-0000-4000-8000-000000000077");
  assert.equal(legacy.password, "Legacy-password-123!");
  assert.match(legacy.email, /@home-cell\.invalid$/);
  const repairedAgain = await post("/api/home-cell/leaders/phone", {
    assignment_id: "legacy-phone-assignment",
    reason: "Retry repair safely",
  });
  assert.equal(repairedAgain.status, 200);
  jar.clear();
  const legacyLogin = await post("/api/home-cell/login", {
    mode: "staff",
    identifier: "07037619850",
    password: legacy.password,
  });
  assert.equal(legacyLogin.status, 200);
  assert.equal(
    (await legacyLogin.json()).next,
    "/home-cell/activate?temporary=1",
  );
  jar.clear();
  const signed = await post("/api/home-cell/login", {
    mode: "staff",
    identifier: "0803 123 4567",
    password: created.temporary_password,
  });
  assert.equal(signed.status, 200);
  assert.equal((await signed.json()).next, "/home-cell/activate?temporary=1");
  assert.equal((await request("/api/home-cell/leaders")).status, 403);
  const blockedPage = await request("/home-cell");
  assert.match(blockedPage.headers.get("location"), /activate/);
  const retained = await post("/api/home-cell/activate", {
    password: created.temporary_password,
  });
  assert.equal(retained.status, 400);
  const changed = await post("/api/home-cell/activate", {
    password: "My-personal-password-987!",
  });
  assert.equal(changed.status, 200);
  assert.equal((await request("/api/home-cell/leaders")).status, 200);
  const loginAgain = await post("/api/home-cell/login", {
    mode: "staff",
    identifier: "+2348031234567",
    password: "My-personal-password-987!",
  });
  assert.equal(loginAgain.status, 200);
  assert.equal((await loginAgain.json()).next, "/home-cell");
  assert.equal(
    (
      await post("/api/home-cell/login", {
        mode: "staff",
        identifier: "08031234567",
        password: created.temporary_password,
      })
    ).status,
    401,
  );
  assert.equal(nativePhoneAttempts, 0);
  console.log(
    "PASS SMS-free phone usernames, legacy repair preserving ID/password, phone-only creation, no-cache credentials, normalized login, mandatory password change, access gating and old-password rejection",
  );

  await login();
  const emailCreated = await post("/api/home-cell/leaders", {
    email: "new.leader@gmail.com",
    full_name: "Gmail Leader",
    // v4.26: Cell and Area Leaders get PINs; Coordinators still receive a temporary password.
    role: "coordinator",
    area_id: area.id,
  });
  assert.equal(emailCreated.status, 200);
  const gmail = await emailCreated.json();
  assert(gmail.temporary_password.length >= 24);
  assert.equal(gmail.login, "new.leader@gmail.com");
  const gmailSigned = await post("/api/home-cell/login", {
    mode: "staff",
    identifier: "new.leader@gmail.com",
    password: gmail.temporary_password,
  });
  assert.equal(gmailSigned.status, 200);
  assert.equal(
    (await gmailSigned.json()).next,
    "/home-cell/activate?temporary=1",
  );
  await login();
  const gmailAssignment = leadershipAssignments.find(
    (x) => x.user_id === gmail.user_id,
  );
  testNonAdmin = true;
  assert.equal(
    (
      await post("/api/home-cell/leaders/password", {
        assignment_id: gmailAssignment.id,
        request_id: randomUUID(),
        reason: "Must not be authorized",
        confirm_shared_password: true,
      })
    ).status,
    403,
  );
  testNonAdmin = false;
  assert.equal(
    (
      await post("/api/home-cell/leaders/password", {
        assignment_id: gmailAssignment.id,
        request_id: randomUUID(),
        reason: "Missing explicit confirmation",
      })
    ).status,
    400,
  );
  passwordProviderFailure = true;
  const uncertain = await post("/api/home-cell/leaders/password", {
    assignment_id: gmailAssignment.id,
    request_id: randomUUID(),
    reason: "Simulated interrupted provider update",
    confirm_shared_password: true,
  });
  assert.equal(uncertain.status, 503);
  assert(!(await uncertain.json()).temporary_password);
  passwordProviderFailure = false;
  passwordAuditFailure = true;
  const audited = await post("/api/home-cell/leaders/password", {
    assignment_id: gmailAssignment.id,
    request_id: randomUUID(),
    reason: "Simulate delayed completion audit",
    confirm_shared_password: true,
  });
  assert.equal(audited.status, 200);
  const recovered = await audited.json();
  assert(recovered.temporary_password);
  assert.equal(recovered.audit_pending, true);
  passwordAuditFailure = false;
  console.log(
    "PASS Gmail new accounts receive dashboard passwords; coordinator reset denied; explicit acknowledgement required; provider failure exposes no credentials; saved password remains recoverable when completion audit fails",
  );
  rateMode = "deny";
  const denied = await post("/api/home-cell/login", {
    mode: "staff",
    identifier: "08031234567",
    password: "wrong",
  });
  assert.equal(denied.status, 429);
  assert.equal(denied.headers.get("retry-after"), "300");
  assert.match(denied.headers.get("x-request-id"), /^[a-f0-9-]{36}$/);
  assert.match(denied.headers.get("cache-control"), /no-store/);
  assert.equal(
    (await post("/api/home-cell/recover", { email: "someone@example.test" }))
      .status,
    429,
  );
  rateMode = "unavailable";
  assert.equal(
    (
      await post("/api/home-cell/login", {
        mode: "staff",
        identifier: "08031234567",
        password: "wrong",
      })
    ).status,
    503,
  );
  rateMode = "allow";
  const oversized = await post("/api/home-cell/login", {
    mode: "staff",
    identifier: "x".repeat(5000),
    password: "wrong",
  });
  assert.equal(oversized.status, 413);
  assert.equal((await post("/api/home-cell/login", null)).status, 400);
  assert(ratePolicies.every((p) => /^[a-f0-9]{64}$/.test(p.p_bucket)));
  const secured = await request("/home-cell/login");
  assert.equal(secured.headers.get("x-content-type-options"), "nosniff");
  assert.match(
    secured.headers.get("content-security-policy"),
    /frame-ancestors 'none'/,
  );
  console.log(
    "PASS HTTP throttling, Retry-After, fail-closed protection, bounded authentication payloads, request IDs, private caching and security headers",
  );
} finally {
  await browser.close();
  child.kill();
  mock.close();
}
