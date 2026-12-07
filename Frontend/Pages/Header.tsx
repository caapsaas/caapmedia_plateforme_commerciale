import React, { useState, useRef, useEffect } from "react";
import { useRouter, Link } from "@tanstack/react-router";
import { Building2, Search } from "lucide-react";
import { UserRole } from "../types";
import IconLogout from "../components/icons/IconLogout";
import IconLock from "../components/icons/IconLock";
import { useI18n } from "../i18n";
import IconGlobe from "../components/icons/IconGlobe";
import IconMenu from "../components/icons/IconMenu";
import NotificationDropdown from "../components/common/NotificationDropdown";
import LogoutConfirmationModal from "../components/common/LogoutConfirmationModal";
import { ErpSelect } from "../components/ui";
import { useAppContext } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getDefaultViewForRole } from "../utils/roleViews";

interface HeaderProps {
  onOpenCommandPalette?: () => void;
}

const Header: React.FC<HeaderProps> = ({ onOpenCommandPalette }) => {
  const { t, language, setLanguage } = useI18n();
  const { dispatch } = useAppContext();
  const { user, subsidiary, logout: authLogout, switchRole, switchSubsidiary } = useAuth();
  const { toast } = useToast();
  const router = useRouter(); // ✅ Router TanStack

  // activeRole est desormais une valeur enforcee cote backend
  // (POST /auth/switch-role, voir AuthContext.switchRole) - pas un simple
  // apercu d'affichage local (l'ancien previewRole d'AppContext).
  const activeRole = user?.activeRole ?? user?.userRole;
  // Roles reellement assignes a l'utilisateur (pas tous les roles du systeme) -
  // meme logique que Frontend_GMO/components/Header.tsx: user.roles.filter(...).length > 1
  const ownRoles = Array.from(new Set([user?.userRole, ...(user?.additionalRoles ?? [])])).filter(
    (r): r is UserRole => !!r
  );

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isSwitchingRole, setIsSwitchingRole] = useState(false);
  const [isSwitchingSubsidiary, setIsSwitchingSubsidiary] = useState(false);

  const allowedSubsidiaries = user?.allowedSubsidiaries ?? (subsidiary
    ? [{ id: subsidiary.id, subsidiaryName: subsidiary.subsidiaryName || subsidiary.name, isHeadquarter: subsidiary.isHeadquarter }]
    : []);

  const profileRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);

  // ✅ Fermer les menus en cliquant en dehors
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        profileRef.current &&
        !profileRef.current.contains(e.target as Node)
      ) {
        setIsProfileMenuOpen(false);
      }
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setIsLangMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!user || !subsidiary) return null;

  const handleRoleChange = async (newRole: UserRole) => {
    if (newRole === activeRole || isSwitchingRole) return;
    setIsSwitchingRole(true);
    try {
      await switchRole(newRole);
      // ✅ Navigation sans reload de page
      router.navigate({ to: getDefaultViewForRole(newRole) });
    } catch (err) {
      console.error('Echec du changement de role', err);
    } finally {
      setIsSwitchingRole(false);
    }
  };

  const handleSubsidiaryChange = async (nextSubsidiaryId: string) => {
    if (!nextSubsidiaryId || nextSubsidiaryId === subsidiary.id || isSwitchingSubsidiary) return;
    setIsSwitchingSubsidiary(true);
    try {
      await switchSubsidiary(nextSubsidiaryId);
      router.invalidate();
    } catch {
      toast('error', t('headerV3.switchSubsidiaryError'));
    } finally {
      setIsSwitchingSubsidiary(false);
    }
  };

  const onMenuButtonClick = () =>
    dispatch({ type: "SET_SIDEBAR_OPEN", payload: true });

  return (
    <header className="bg-white/95 backdrop-blur-xs border-b border-[var(--border)] z-20 no-print">
      <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-5 md:px-8 py-2.5 flex justify-between items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onMenuButtonClick}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100 transition-colors focus:outline-none md:hidden shrink-0"
            aria-label={t("header.openMenu")}
          >
            <IconMenu className="h-5 w-5 text-slate-700" />
          </button>

          {allowedSubsidiaries.length > 1 ? (
            <ErpSelect
              ariaLabel={t('headerV3.activeSubsidiary')}
              value={subsidiary.id}
              onChange={(nextId) => handleSubsidiaryChange(String(nextId))}
              disabled={isSwitchingSubsidiary}
              size="sm"
              variant="subtle"
              leadingIcon={<Building2 className="w-3.5 h-3.5 text-slate-400" />}
              className="min-w-0 flex-1 max-w-[200px] sm:flex-none sm:min-w-[180px] sm:max-w-[260px]"
              options={allowedSubsidiaries.map((sub) => ({
                value: sub.id,
                label: sub.subsidiaryName || sub.id,
                badge: sub.isHeadquarter ? 'Siège' : undefined,
              }))}
            />
          ) : (
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-slate-50 border border-[var(--border)] text-xs font-medium text-slate-600">
              <Building2 className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span className="truncate max-w-[180px]">{subsidiary.subsidiaryName || subsidiary.name}</span>
            </div>
          )}

          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="hidden sm:flex items-center justify-between gap-4 px-3 py-1.5 w-56 md:w-64 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--muted)]/60 hover:bg-[var(--muted)] text-xs text-[var(--muted-foreground)] transition-colors cursor-pointer shrink-0"
            >
              <span className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5" />
                <span>{t('headerV3.searchTrigger')}</span>
              </span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-white border border-[var(--border)] rounded text-slate-600">
                Ctrl+K
              </kbd>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 md:gap-4 shrink-0">

          <NotificationDropdown />

          {/* Menu langue */}
          <div className="relative" ref={langRef}>
            <button
              onClick={() => setIsLangMenuOpen((v) => !v)}
              className="p-2 rounded-full hover:bg-slate-200 transition-colors focus:outline-none"
              aria-haspopup="true"
              aria-expanded={isLangMenuOpen}
            >
              <IconGlobe className="h-6 w-6 text-slate-600" />
            </button>
            {isLangMenuOpen && (
              <div
                className="absolute right-0 mt-2 w-40 bg-white rounded-[var(--radius-md)] border border-[var(--border)] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14)] p-1.5 z-30 animate-modal-in"
                role="menu"
              >
                {(["fr", "en"] as const).map((lang) => (
                  <button
                    key={lang}
                    onClick={() => {
                      setLanguage(lang);
                      setIsLangMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 rounded-[var(--radius-sm)] text-xs cursor-pointer transition-colors ${language === lang ? "bg-[#F4FCE3] font-semibold text-[#2F3E00]" : "text-slate-700 hover:bg-slate-50"}`}
                    role="menuitem"
                  >
                    {lang === "fr" ? "Français" : "English"}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Menu profil */}
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => setIsProfileMenuOpen((v) => !v)}
              className="flex items-center space-x-2.5 focus:outline-none cursor-pointer"
              aria-haspopup="true"
              aria-expanded={isProfileMenuOpen}
            >
              <span
                aria-hidden="true"
                className="h-9 w-9 rounded-full bg-[#F4FCE3] border border-[#DCF29D] text-[#3F5300] font-semibold text-xs flex items-center justify-center shrink-0"
              >
                {(user.userName || 'U')
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() ?? '')
                  .join('') || 'U'}
              </span>
              <div className="text-left hidden md:block">
                <div className="font-semibold text-[13px] text-slate-800 leading-tight">
                  {user.userName}
                </div>
                <div className="text-[11px] text-slate-400 leading-tight">
                  {t(`roles.${activeRole}`)}
                </div>
              </div>
            </button>

            {isProfileMenuOpen && (
              <div
                className="absolute right-0 mt-2 w-52 bg-white rounded-[var(--radius-md)] border border-[var(--border)] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14)] p-1.5 z-30 animate-modal-in"
                role="menu"
              >
                <Link
                  to="/dashboard/security"
                  onClick={() => setIsProfileMenuOpen(false)}
                  className="w-full text-left px-3 py-2 rounded-[var(--radius-sm)] text-xs text-slate-700 hover:bg-slate-50 flex items-center space-x-2 cursor-pointer"
                  role="menuitem"
                >
                  <IconLock className="h-3.5 w-3.5 text-slate-400" />
                  <span>{t("security.title")}</span>
                </Link>
                <button
                  onClick={() => {
                    setIsProfileMenuOpen(false);
                    setIsLogoutConfirmOpen(true);
                  }}
                  className="w-full text-left px-3 py-2 rounded-[var(--radius-sm)] text-xs text-red-600 hover:bg-red-50 flex items-center space-x-2 cursor-pointer"
                  role="menuitem"
                >
                  <IconLogout className="h-3.5 w-3.5" />
                  <span>{t("common.logout")}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs de rôles: affichees uniquement quand l'utilisateur a plusieurs
          roles qui lui sont reellement assignes (pas tous les roles du
          systeme) - meme emplacement et meme condition que
          Frontend_GMO/components/Header.tsx. */}
      {ownRoles.length > 1 && (
        <div className="border-t border-[var(--border)] bg-slate-50/40">
          <nav
            className="-mb-px max-w-[1440px] mx-auto w-full px-5 md:px-8 flex space-x-5 overflow-x-auto"
            aria-label="Tabs"
          >
            {ownRoles.map((role) => (
              <button
                key={role}
                onClick={() => handleRoleChange(role)}
                disabled={isSwitchingRole}
                className={`${
                  activeRole === role
                    ? "border-[#8FB300] text-slate-900 font-semibold"
                    : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
                } whitespace-nowrap py-2 px-1 border-b-2 font-medium text-xs transition-colors focus:outline-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
                aria-current={activeRole === role ? "page" : undefined}
              >
                {t(`roles.${role}`)}
              </button>
            ))}
          </nav>
        </div>
      )}
      <LogoutConfirmationModal
        isOpen={isLogoutConfirmOpen}
        onClose={() => setIsLogoutConfirmOpen(false)}
        onConfirm={() => {
          setIsLogoutConfirmOpen(false);
          authLogout();
          // authLogout() ne fait que vider l'etat auth - TanStack Router ne
          // re-evalue pas automatiquement beforeLoad sur une route deja resolue.
          router.navigate({ to: '/login', replace: true });
        }}
      />
    </header>
  );
};

export default Header;
