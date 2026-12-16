import type { ThemePreference } from "@aldoha/shared";
import { useAuth } from "../lib/authContext";
import { Badge, Button, Card } from "../components/ui/Primitives";

export function ProfilePage() {
  const { user, setTheme } = useAuth();
  if (!user) return null;

  const themes: Array<{ id: ThemePreference; title: string; desc: string }> = [
    {
      id: "THEME_LIGHT",
      title: "Clinical Light",
      desc: "High-clarity daylight palette for reception & daytime reporting.",
    },
    {
      id: "THEME_DARK",
      title: "Clinical Slate Dark",
      desc: "Low-glare dark palette (color tokens only; identical layout).",
    },
  ];

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-lg font-bold text-ink">My Profile &amp; Theme</h1>

      <Card title="Account Details">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <dt className="text-muted">Username</dt>
          <dd className="font-medium text-ink">{user.username}</dd>
          <dt className="text-muted">Full Name</dt>
          <dd className="font-medium text-ink">{user.fullName}</dd>
          <dt className="text-muted">Role</dt>
          <dd>
            <Badge tone="neutral">{user.roleName}</Badge>
          </dd>
          <dt className="text-muted">Account Status</dt>
          <dd>
            <Badge tone="success">ACTIVE</Badge>
          </dd>
        </dl>
      </Card>

      <Card title="Personal Visual Theme (2 Approved Themes)">
        <div className="grid gap-3 sm:grid-cols-2">
          {themes.map((t) => {
            const active = user.themePreference === t.id;
            return (
              <div
                key={t.id}
                className={`rounded-lg border p-3 ${
                  active ? "border-accent bg-surface-alt" : "border-subtle bg-surface"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-ink">{t.title}</span>
                  {active && <Badge tone="success">Active</Badge>}
                </div>
                <p className="mt-1 text-xs text-muted">{t.desc}</p>
                <Button
                  size="sm"
                  variant={active ? "secondary" : "primary"}
                  className="mt-3"
                  disabled={active}
                  onClick={() => void setTheme(t.id)}
                >
                  {active ? "Selected" : "Apply Theme"}
                </Button>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
