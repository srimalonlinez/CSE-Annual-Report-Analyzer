import { useMemo, useState } from "react";
import {
  Bell, BriefcaseBusiness, CalendarDays, ChartCandlestick, ChevronRight, ChevronsUpDown, LayoutDashboard, ListFilter, LogOut, Moon,
  Network, Search, Star, Sun,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuBadge,
  SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { go } from "@/lib/router";
import { useAppData } from "../../AppData";
import { applyTheme, setTheme, storedTheme } from "../../theme";
import { sg, tone } from "../../util";

export const NAV = [
  { group: "Market", items: [
    { page: "overview", label: "Market overview", icon: LayoutDashboard },
    { page: "screener", label: "Screener", icon: ListFilter },
    { page: "groups", label: "Ownership groups", icon: Network },
    { page: "calendar", label: "Calendar", icon: CalendarDays },
  ] },
  { group: "Your workspace", items: [
    { page: "watchlist", label: "Watchlist", icon: Star },
    { page: "portfolio", label: "Portfolio", icon: BriefcaseBusiness },
    { page: "alerts", label: "Alerts", icon: Bell },
  ] },
];

function SectorBrowser({ cos, current }) {
  const { setOpenMobile } = useSidebar();
  const sectors = useMemo(() => {
    const m = {};
    for (const c of cos) (m[c.sector] ||= []).push(c);
    return Object.entries(m).sort(([a], [b]) => a.localeCompare(b));
  }, [cos]);
  const [open, setOpen] = useState(null);
  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Browse by sector</SidebarGroupLabel>
      <SidebarMenu>
        {sectors.map(([sec, list]) => (
          <Collapsible key={sec} open={open === sec} onOpenChange={(o) => setOpen(o ? sec : null)} className="group/sector">
            <SidebarMenuItem>
              <CollapsibleTrigger asChild>
                <SidebarMenuButton className="pr-12">
                  <ChevronRight className="transition-transform group-data-[state=open]/sector:rotate-90" />
                  <span className="truncate">{sec}</span>
                </SidebarMenuButton>
              </CollapsibleTrigger>
              <SidebarMenuBadge>{list.length}</SidebarMenuBadge>
              <CollapsibleContent>
                {open === sec && (
                  <SidebarMenuSub>
                    {list.map((c) => (
                      <SidebarMenuSubItem key={c.symbol}>
                        <SidebarMenuSubButton isActive={current === c.symbol} className="h-auto cursor-pointer py-1"
                          onClick={() => { go(["company", c.symbol]); setOpenMobile(false); }}>
                          <span className="min-w-0 flex-1 truncate">{c.name}</span>
                          <span className={cn("shrink-0 text-[11px] tabular-nums", tone(c.change_pct))}>{c.change_pct == null ? "" : sg(c.change_pct)}</span>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                )}
              </CollapsibleContent>
            </SidebarMenuItem>
          </Collapsible>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}

function UserMenu() {
  const { user, onLogout } = useAppData();
  const [dark, setDark] = useState(() => applyTheme(storedTheme()));
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
              <Avatar className="size-8 rounded-lg"><AvatarFallback className="rounded-lg">{user.email.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{user.email}</span>
                <span className="truncate text-xs text-muted-foreground capitalize">{user.plan} plan</span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
            <DropdownMenuLabel className="font-normal"><div className="truncate text-sm font-medium">{user.email}</div>
              <div className="text-xs text-muted-foreground capitalize">{user.plan} plan</div></DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setDark(setTheme(dark ? "light" : "dark"))}>{dark ? <Sun /> : <Moon />}{dark ? "Light theme" : "Dark theme"}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onLogout}><LogOut />Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export function AppSidebar({ route, onSearch }) {
  const { cos, bySymbol, wl, alerts, recent } = useAppData();
  const { setOpenMobile } = useSidebar();
  const current = route.page === "company" ? route.args[0] : null;
  const nav = (page) => { go(page); setOpenMobile(false); };
  const badge = { watchlist: wl.length || null, alerts: alerts || null };
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" onClick={() => nav("overview")} tooltip="CSE Stock Analyzer">
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-up/15 text-up"><ChartCandlestick className="size-4" /></div>
              <div className="grid flex-1 text-left text-sm leading-tight"><span className="truncate font-semibold">CSE Stock Analyzer</span>
                <span className="truncate text-xs text-muted-foreground">Colombo Stock Exchange</span></div>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={onSearch} tooltip="Search companies (Ctrl K)" variant="outline" className="text-muted-foreground">
              <Search /><span>Search companies…</span><Kbd className="ml-auto group-data-[collapsible=icon]:hidden">Ctrl K</Kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {NAV.map((g) => (
          <SidebarGroup key={g.group}>
            <SidebarGroupLabel>{g.group}</SidebarGroupLabel>
            <SidebarMenu>
              {g.items.map((it) => (
                <SidebarMenuItem key={it.page}>
                  <SidebarMenuButton isActive={route.page === it.page} tooltip={it.label} onClick={() => nav(it.page)}>
                    <it.icon /><span>{it.label}</span>
                  </SidebarMenuButton>
                  {badge[it.page] != null && (
                    <SidebarMenuBadge className={cn(it.page === "alerts" && "rounded-full bg-destructive/15 text-destructive")}>{badge[it.page]}</SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
        {recent.length > 0 && (
          <SidebarGroup className="group-data-[collapsible=icon]:hidden">
            <SidebarGroupLabel>Recently viewed</SidebarGroupLabel>
            <SidebarMenu>
              {recent.filter((s) => bySymbol[s]).map((s) => { const c = bySymbol[s]; return (
                <SidebarMenuItem key={s}>
                  <SidebarMenuButton isActive={current === s} onClick={() => { go(["company", s]); setOpenMobile(false); }} className="pr-16">
                    <span className="truncate">{c.name}</span>
                  </SidebarMenuButton>
                  <SidebarMenuBadge className={cn("tabular-nums", tone(c.change_pct))}>{c.change_pct == null ? "—" : sg(c.change_pct)}</SidebarMenuBadge>
                </SidebarMenuItem>); })}
            </SidebarMenu>
          </SidebarGroup>
        )}
        <SectorBrowser cos={cos} current={current} />
      </SidebarContent>
      <SidebarFooter><UserMenu /></SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

export const MarketBadge = ({ market }) => (!market ? null : (
  <Badge variant="outline" className={cn("gap-1.5", market.market.live && "border-up/40 text-up")}>
    <span className={cn("size-2 rounded-full bg-muted-foreground", market.market.live && "animate-pulse bg-up")} />{market.market.label}
  </Badge>
));
