"use client";
import { useActionState, useEffect, useState } from "react";
import { MoreHorizontalIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError, SubmitButton, TextField, selectClass } from "@/components/shared/form-fields";
import { useActionToast } from "@/components/shared/action-toast";
import { createMemberAction, resetPasswordAction, setMemberActiveAction, updateMemberAction } from "@/modules/users/actions";

type Role = { id: string; key: string; name: string };
type Outlet = { id: string; name: string };
type Member = {
  id: string; name: string; email: string; isActive: boolean; allOutlets: boolean;
  role: Role; outletIds: string[]; outletNames: string[];
};

function OutletPicker({ outlets, allDefault, selected, errors }: { outlets: Outlet[]; allDefault: boolean; selected: string[]; errors?: string[] }) {
  const [all, setAll] = useState(allDefault);
  return (
    <div className="grid gap-2">
      <Label>Akses outlet</Label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="allOutlets" checked={all} onChange={(e) => setAll(e.target.checked)} className="size-4 accent-primary" />
        Semua outlet (termasuk outlet baru)
      </label>
      {!all && (
        <div className="grid gap-1.5 rounded-md border p-3">
          {outlets.map((o) => (
            <label key={o.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="outletIds" value={o.id} defaultChecked={selected.includes(o.id)} className="size-4 accent-primary" />
              {o.name}
            </label>
          ))}
        </div>
      )}
      <FieldError errors={errors} />
    </div>
  );
}

function RoleSelect({ roles, isOwner, defaultValue, errors }: { roles: Role[]; isOwner: boolean; defaultValue?: string; errors?: string[] }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="f-roleId">Peran</Label>
      <select id="f-roleId" name="roleId" defaultValue={defaultValue ?? roles.find((r) => r.key === "cashier")?.id} className={selectClass}>
        {roles.filter((r) => isOwner || r.key !== "owner").map((r) => (
          <option key={r.id} value={r.id}>{r.name}</option>
        ))}
      </select>
      <FieldError errors={errors} />
    </div>
  );
}

function CreateMemberCard({ roles, outlets, isOwner }: { roles: Role[]; outlets: Outlet[]; isOwner: boolean }) {
  const [state, action] = useActionState(createMemberAction, null);
  // React resets the uncontrolled form after each submission.
  useActionToast(state);
  const fe = state?.fieldErrors;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><UserPlusIcon className="size-4" /> Tambah pengguna</CardTitle>
        <CardDescription>Berikan email dan kata sandi awal kepada karyawan secara langsung.</CardDescription>
      </CardHeader>
      <form action={action} noValidate>
        <CardContent className="grid gap-4">
          <TextField label="Nama" name="name" errors={fe?.name} />
          <TextField label="Email" name="email" type="email" errors={fe?.email} />
          <TextField label="Kata sandi awal" name="password" type="password" autoComplete="new-password" hint="Minimal 8 karakter" errors={fe?.password} />
          <TextField label="Jabatan (opsional)" name="jobTitle" errors={fe?.jobTitle} />
          <RoleSelect roles={roles} isOwner={isOwner} errors={fe?.roleId} />
          <OutletPicker outlets={outlets} allDefault={false} selected={outlets.length === 1 ? [outlets[0].id] : []} errors={fe?.outletIds} />
        </CardContent>
        <CardFooter className="mt-4 justify-end border-t pt-4">
          <SubmitButton>Tambah pengguna</SubmitButton>
        </CardFooter>
      </form>
    </Card>
  );
}

function EditMemberSheet({ member, roles, outlets, isOwner, onClose }: { member: Member; roles: Role[]; outlets: Outlet[]; isOwner: boolean; onClose: () => void }) {
  const [state, action] = useActionState(updateMemberAction, null);
  const [pwState, pwAction] = useActionState(resetPasswordAction, null);
  useActionToast(state);
  useActionToast(pwState);
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto bg-background p-6 sm:w-96">
        <SheetTitle>{member.name}</SheetTitle>
        <p className="text-sm text-muted-foreground">{member.email}</p>
        <form action={action} className="mt-6 grid gap-4" noValidate>
          <input type="hidden" name="membershipId" value={member.id} />
          <RoleSelect roles={roles} isOwner={isOwner} defaultValue={member.role.id} errors={state?.fieldErrors?.roleId} />
          <OutletPicker outlets={outlets} allDefault={member.allOutlets} selected={member.outletIds} errors={state?.fieldErrors?.outletIds} />
          <SubmitButton>Simpan hak akses</SubmitButton>
        </form>
        <form action={pwAction} className="mt-8 grid gap-3 border-t pt-6" noValidate>
          <input type="hidden" name="membershipId" value={member.id} />
          <div className="text-sm font-medium">Atur ulang kata sandi</div>
          <TextField label="Kata sandi baru" name="password" type="password" autoComplete="new-password" errors={pwState?.fieldErrors?.password} />
          <SubmitButton pendingText="Mengatur ulang...">Atur ulang</SubmitButton>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function ToggleActiveItem({ member }: { member: Member }) {
  const [state, action] = useActionState(setMemberActiveAction, null);
  useActionToast(state);
  return (
    <form action={action}>
      <input type="hidden" name="membershipId" value={member.id} />
      <input type="hidden" name="active" value={String(!member.isActive)} />
      <button type="submit" className="w-full text-left">{member.isActive ? "Nonaktifkan" : "Aktifkan kembali"}</button>
    </form>
  );
}

export function UsersManager({ members, roles, outlets, currentMembershipId, isOwner }: {
  members: Member[]; roles: Role[]; outlets: Outlet[]; currentMembershipId: string; isOwner: boolean;
}) {
  const [editing, setEditing] = useState<Member | null>(null);
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <Card className="py-0 xl:col-span-2">
        <CardContent className="px-0">
          {members.length === 0 ? (
            <EmptyState icon={UsersIcon} title="Belum ada pengguna" className="m-5" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Nama</TableHead>
                  <TableHead>Peran</TableHead>
                  <TableHead>Outlet</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-5"><span className="sr-only">Aksi</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => {
                  const self = m.id === currentMembershipId;
                  const locked = self || (m.role.key === "owner" && !isOwner);
                  return (
                    <TableRow key={m.id} className={m.isActive ? "" : "opacity-60"}>
                      <TableCell className="pl-5">
                        <div className="font-medium">{m.name}{self && <span className="ml-1 text-xs text-muted-foreground">(Anda)</span>}</div>
                        <div className="text-xs text-muted-foreground">{m.email}</div>
                      </TableCell>
                      <TableCell>{m.role.name}</TableCell>
                      <TableCell className="max-w-48 truncate text-muted-foreground">{m.allOutlets ? "Semua outlet" : m.outletNames.join(", ")}</TableCell>
                      <TableCell>{m.isActive ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Nonaktif</Badge>}</TableCell>
                      <TableCell className="pr-5 text-right">
                        {!locked && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" aria-label={`Aksi untuk ${m.name}`}><MoreHorizontalIcon /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => setEditing(m)}>Ubah akses & kata sandi</DropdownMenuItem>
                              <DropdownMenuItem onSelect={(e) => e.preventDefault()}><ToggleActiveItem member={m} /></DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <CreateMemberCard roles={roles} outlets={outlets} isOwner={isOwner} />
      {editing && <EditMemberSheet member={editing} roles={roles} outlets={outlets} isOwner={isOwner} onClose={() => setEditing(null)} />}
    </div>
  );
}
