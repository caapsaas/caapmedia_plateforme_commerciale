import React, { useState } from 'react';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import { Subsidiary, User, UserRole } from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import UserFormModal from './UserFormModal';
import ConfirmationModal from '../common/ConfirmationModal';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Building2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
    getUsersPaginated,
    registerUser,
    updateUser,
    deleteUser,
    transferUser,
    updateSubsidiaryAccess,
    UserRegisterData,
    UserUpdateData,
} from '../../services/apiCommon/apiUserAuth';
import { getSubsidiaries } from '../../services/apiCommon/apiSubsidiaries';
import SlideOverDrawer from '../common/SlideOverDrawer';
import { Badge, Button, EntityCell } from '../ui';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import CrmListSkeleton from '../ui/CrmListSkeleton';
import Pagination from '../common/Pagination';

const USERS_PAGE_SIZE = 10;

const UserManagement: React.FC = () => {
    const { t } = useI18n();
    const toast = useToast();
    const { subsidiary, user: currentUser } = useAuth();
    const isSuperAdmin = currentUser?.userRole === UserRole.SUPER_ADMIN || currentUser?.additionalRoles?.includes(UserRole.SUPER_ADMIN) === true;
    const queryClient = useQueryClient();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [deletingUser, setDeletingUser] = useState<User | null>(null);
    const [transferTargetUser, setTransferTargetUser] = useState<User | null>(null);
    const [transferToSubsidiaryId, setTransferToSubsidiaryId] = useState('');
    const [transferReason, setTransferReason] = useState('');
    const [accessTargetUser, setAccessTargetUser] = useState<User | null>(null);
    const [selectedAccessIds, setSelectedAccessIds] = useState<string[]>([]);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');

    // --- Data Fetching ---
    const { data: paginatedUsers, isLoading: isLoadingUsers } = useQuery({
        queryKey: ['users', 'paginated', isSuperAdmin ? 'global' : subsidiary?.id, page, search],
        queryFn: () => getUsersPaginated({ page, limit: USERS_PAGE_SIZE, search: search || undefined }),
        enabled: isSuperAdmin || !!subsidiary,
    });
    const users = paginatedUsers?.data ?? [];
    const usersMeta = paginatedUsers?.meta;
    const { data: allSubsidiaries = [], isLoading: isLoadingSubs } = useQuery<Subsidiary[]>({
        queryKey: ['subsidiaries'],
        queryFn: getSubsidiaries,
    });

    // --- Mutations ---
    const { mutate: createUser } = useMutation({
        mutationFn: (data: UserRegisterData) => registerUser(data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
            toast.success('Utilisateur créé!', 'L\'utilisateur a été créé avec succès.');
            handleCloseModals();
        },
        onError: () => {
            toast.error('Erreur de création', 'Une erreur est survenue lors de la création de l\'utilisateur.');
        }
    });
    const { mutate: editUser } = useMutation({
        mutationFn: ({ id, data }: { id: string, data: UserUpdateData }) => updateUser(id, data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
            toast.success('Utilisateur modifié!', 'L\'utilisateur a été modifié avec succès.');
            handleCloseModals();
        },
        onError: () => {
            toast.error('Erreur de modification', 'Une erreur est survenue lors de la modification de l\'utilisateur.');
        }
    });
    const { mutate: onDelete } = useMutation({ 
        mutationFn: deleteUser, 
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
            toast.success('Utilisateur supprimé!', 'L\'utilisateur a été supprimé avec succès.');
            handleCloseModals();
        },
        onError: () => {
            toast.error('Erreur de suppression', 'Une erreur est survenue lors de la suppression de l\'utilisateur.');
        }
    });

    const transferMutation = useMutation({
        mutationFn: ({ userId, toSubsidiaryId, reason }: { userId: string; toSubsidiaryId: string; reason?: string }) =>
            transferUser(userId, { toSubsidiaryId, reason }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
            toast.success(t('userGovernance.transferSuccess'), '');
            setTransferTargetUser(null);
            setTransferToSubsidiaryId('');
            setTransferReason('');
        },
        onError: () => {
            toast.error('Erreur', 'Impossible de muter cet utilisateur.');
        },
    });

    const accessMutation = useMutation({
        mutationFn: ({ userId, subsidiaryIds }: { userId: string; subsidiaryIds: string[] }) =>
            updateSubsidiaryAccess(userId, subsidiaryIds),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['users'] });
            toast.success(t('userGovernance.accessSuccess'), '');
            setAccessTargetUser(null);
        },
        onError: () => {
            toast.error('Erreur', 'Impossible de mettre à jour les accès multi-filiales.');
        },
    });

    const handleOpenTransferDrawer = (u: User) => {
        setTransferTargetUser(u);
        const firstOther = allSubsidiaries.find((s) => s.id !== u.subsidiaryId);
        setTransferToSubsidiaryId(firstOther?.id || '');
        setTransferReason('');
    };

    const handleOpenAccessDrawer = (u: User) => {
        setAccessTargetUser(u);
        setSelectedAccessIds(u.subsidiaryAccessIds ?? []);
    };

    const toggleAccessSubsidiary = (subId: string) => {
        setSelectedAccessIds((prev) =>
            prev.includes(subId) ? prev.filter((id) => id !== subId) : [...prev, subId],
        );
    };

    const handleOpenAddModal = () => {
        setEditingUser(null);
        setIsModalOpen(true);
    };

    const handleOpenEditModal = (user: User) => {
        setEditingUser(user);
        setIsModalOpen(true);
    };

    const handleOpenDeleteModal = (user: User) => {
        setDeletingUser(user);
    };

    const handleCloseModals = () => {
        setIsModalOpen(false);
        setDeletingUser(null);
        setEditingUser(null);
    };

    const handleSaveUser = (userData: Omit<User, 'id'> & { id?: string }) => {
        const { id, ...data } = userData;
        
        // Validation pour s'assurer que subsidiaryId est présent pour les nouveaux utilisateurs uniquement
        if (!id && (!data.subsidiaryId || data.subsidiaryId.trim() === '')) {
            toast.error('Erreur de validation', 'Une filiale doit être sélectionnée pour créer un utilisateur.');
            return;
        }
        
        if (id) {
            editUser({ id, data });
        } else {
            createUser(data as UserRegisterData);
        }
    };

    const handleDeleteUser = () => {
        if (deletingUser) {
            onDelete(deletingUser.id);
        }
    };

    if (!subsidiary && !isSuperAdmin) {
        return <CrmListSkeleton columns={5} />;
    }

    const totalUsersCount = usersMeta?.total ?? users.length;
    const roleGroups = [
        {
            title: 'Administration & Direction',
            roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR],
        },
        {
            title: 'Commerce & Caisse',
            roles: [UserRole.COMMERCIAL, UserRole.CAISSIER],
        },
        {
            title: 'Production, Achats & RH',
            roles: [UserRole.PRODUCTION_DIRECTOR, UserRole.PURCHASING_MANAGER, UserRole.HR_MANAGER, UserRole.PRE_HIRE_MANAGER, UserRole.SECRETARY],
        },
    ];

    return (
        <div className="space-y-5">
            {/* Cartes synthétiques par pôle de rôles (modèle Administrators ERP) */}
            {!isLoadingUsers && users.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {roleGroups.map((group) => {
                        const members = users.filter((u) => group.roles.includes(u.userRole));
                        return (
                            <div
                                key={group.title}
                                className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 shadow-2xs space-y-3"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <h4 className="text-xs font-semibold text-slate-900">{group.title}</h4>
                                    <Badge variant="neutral" size="sm">{members.length}</Badge>
                                </div>
                                {members.length === 0 ? (
                                    <p className="text-xs text-slate-400 py-3">Aucun membre sur cette page.</p>
                                ) : (
                                    <div className="space-y-2.5">
                                        {members.slice(0, 3).map((m) => (
                                            <div key={m.id} className="flex items-center justify-between gap-2">
                                                <EntityCell name={m.userName} subtitle={m.email} size="sm" />
                                                <Badge variant="primary" size="sm">
                                                    {t(`roles.${m.userRole}`)}
                                                </Badge>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            <div className="bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
                <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
                    <div>
                        <h3 className="text-[14px] font-semibold text-slate-900">
                            {t('configuration.userManagement')}
                            <span className="ml-2 text-xs font-normal text-slate-400 tabular-nums">
                                ({totalUsersCount})
                            </span>
                        </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <input
                            type="search"
                            value={search}
                            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                            placeholder={t('common.search')}
                            aria-label={t('common.search')}
                            className="h-9 w-56 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-3 text-sm focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40"
                        />
                        <button
                            onClick={handleOpenAddModal}
                            className="h-9 flex items-center space-x-2 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#adc40f] transition-colors cursor-pointer"
                        >
                            <IconPlus className="h-4 w-4" />
                            <span>{t('configuration.addUser')}</span>
                        </button>
                    </div>
                </div>
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
                    <table className="w-full text-xs text-left text-slate-600">
                        <thead className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide bg-slate-50/90 border-b border-[var(--border)]">
                            <tr>
                                <th scope="col" className="px-4 py-2.5">{t('configuration.name')}</th>
                                <th scope="col" className="px-4 py-2.5">{t('configuration.role')}</th>
                                {isSuperAdmin && <th scope="col" className="px-4 py-2.5">Filiale</th>}
                                <th scope="col" className="px-4 py-2.5 text-center">{t('common.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                            {isLoadingUsers ? (
                                <TableSkeleton rows={USERS_PAGE_SIZE} columns={isSuperAdmin ? 4 : 3} />
                            ) : users.length === 0 ? (
                                <tr>
                                    <td colSpan={isSuperAdmin ? 4 : 3}>
                                        <EmptyState icon="inbox" title="Aucun utilisateur trouvé" />
                                    </td>
                                </tr>
                            ) : users.map((user) => (
                                <tr key={user.id} className="bg-white hover:bg-slate-50/70 transition-colors">
                                    <td className="px-4 py-3">
                                        <EntityCell name={user.userName} subtitle={user.email} size="sm" />
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex flex-wrap gap-1">
                                            <Badge variant="primary" size="sm">
                                                {t(`roles.${user.userRole}`)}
                                            </Badge>
                                            {(user.additionalRoles ?? []).map(role => (
                                                <Badge key={role} variant="neutral" size="sm">
                                                    {t(`roles.${role}`)}
                                                </Badge>
                                            ))}
                                        </div>
                                    </td>
                                    {isSuperAdmin && (
                                        <td className="px-4 py-3">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span>{user.subsidiary?.subsidiaryName || user.subsidiary?.name || '—'}</span>
                                                {(user.subsidiaryAccessIds?.length ?? 0) > 0 && (
                                                    <Badge variant="info" size="sm">+{user.subsidiaryAccessIds!.length}</Badge>
                                                )}
                                            </div>
                                        </td>
                                    )}
                                    <td className="px-4 py-3 text-center space-x-1 whitespace-nowrap">
                                    {isSuperAdmin && (
                                        <>
                                            <button
                                                onClick={() => handleOpenTransferDrawer(user)}
                                                className="p-2 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-full transition-colors"
                                                title={t('userGovernance.transferAction')}
                                                aria-label={t('userGovernance.transferAction')}
                                            >
                                                <ArrowRightLeft className="h-4 w-4" />
                                            </button>
                                            <button
                                                onClick={() => handleOpenAccessDrawer(user)}
                                                className="p-2 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-full transition-colors"
                                                title={t('userGovernance.accessAction')}
                                                aria-label={t('userGovernance.accessAction')}
                                            >
                                                <Building2 className="h-4 w-4" />
                                            </button>
                                        </>
                                    )}
                                    <button onClick={() => handleOpenEditModal(user)} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-100 rounded-full transition-colors" aria-label={t('common.edit')}>
                                        <IconEdit className="h-5 w-5" />
                                    </button>
                                    <button onClick={() => handleOpenDeleteModal(user)} className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-100 rounded-full transition-colors" aria-label={t('common.delete')}>
                                        <IconDelete className="h-5 w-5" />
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {usersMeta && <Pagination meta={usersMeta} onPageChange={setPage} />}
            </div>

            {isModalOpen && (
                <UserFormModal
                    isOpen={isModalOpen}
                    onClose={handleCloseModals}
                    onSave={handleSaveUser}
                    user={editingUser}
                    subsidiaries={allSubsidiaries}
                    currentSubsidiaryId={subsidiary?.id || (allSubsidiaries.length > 0 ? allSubsidiaries[0].id : '')}
                />
            )}
            {deletingUser && (
                 <ConfirmationModal
                    isOpen={!!deletingUser}
                    onClose={handleCloseModals}
                    onConfirm={handleDeleteUser}
                    title={t('configuration.modal.deleteUserTitle')}
                    message={t('configuration.modal.deleteConfirmMessage', {itemName: deletingUser.userName})}
                />
            )}

            <SlideOverDrawer
                isOpen={!!transferTargetUser}
                onClose={() => setTransferTargetUser(null)}
                title={t('userGovernance.transferTitle')}
                subtitle={transferTargetUser ? `${transferTargetUser.userName} (${transferTargetUser.subsidiary?.subsidiaryName || ''})` : undefined}
                footer={
                    <div className="flex justify-end gap-2">
                        <Button variant="secondary" size="sm" onClick={() => setTransferTargetUser(null)}>
                            {t('common.cancel')}
                        </Button>
                        <Button
                            variant="primary"
                            size="sm"
                            isLoading={transferMutation.isPending}
                            disabled={!transferToSubsidiaryId}
                            onClick={() =>
                                transferTargetUser &&
                                transferMutation.mutate({
                                    userId: transferTargetUser.id,
                                    toSubsidiaryId: transferToSubsidiaryId,
                                    reason: transferReason.trim() || undefined,
                                })
                            }
                        >
                            {t('userGovernance.transferSubmit')}
                        </Button>
                    </div>
                }
            >
                <div className="space-y-4">
                    <div>
                        <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                            {t('userGovernance.transferTarget')}
                        </label>
                        <select
                            value={transferToSubsidiaryId}
                            onChange={(e) => setTransferToSubsidiaryId(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-[var(--border)] rounded-[var(--radius-sm)] bg-white focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
                        >
                            {allSubsidiaries
                                .filter((s) => s.id !== transferTargetUser?.subsidiaryId)
                                .map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.subsidiaryName}
                                    </option>
                                ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                            {t('userGovernance.transferReason')}
                        </label>
                        <textarea
                            rows={3}
                            value={transferReason}
                            onChange={(e) => setTransferReason(e.target.value)}
                            placeholder="Ex: Renfort opérationnel Q4 Douala"
                            className="w-full px-3 py-2 text-sm border border-[var(--border)] rounded-[var(--radius-sm)] bg-white focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
                        />
                    </div>
                </div>
            </SlideOverDrawer>

            <SlideOverDrawer
                isOpen={!!accessTargetUser}
                onClose={() => setAccessTargetUser(null)}
                title={t('userGovernance.accessTitle')}
                subtitle={accessTargetUser?.userName}
                footer={
                    <div className="flex justify-end gap-2">
                        <Button variant="secondary" size="sm" onClick={() => setAccessTargetUser(null)}>
                            {t('common.cancel')}
                        </Button>
                        <Button
                            variant="primary"
                            size="sm"
                            isLoading={accessMutation.isPending}
                            onClick={() =>
                                accessTargetUser &&
                                accessMutation.mutate({
                                    userId: accessTargetUser.id,
                                    subsidiaryIds: selectedAccessIds,
                                })
                            }
                        >
                            {t('userGovernance.accessSubmit')}
                        </Button>
                    </div>
                }
            >
                <div className="space-y-3">
                    <p className="text-xs text-[var(--muted-foreground)]">
                        {t('userGovernance.accessHint')}
                    </p>
                    <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-[var(--radius-md)]">
                        {allSubsidiaries.map((s) => {
                            const isHome = s.id === accessTargetUser?.subsidiaryId;
                            const isChecked = isHome || selectedAccessIds.includes(s.id);
                            return (
                                <label
                                    key={s.id}
                                    className="flex items-center justify-between px-3.5 py-2.5 text-sm cursor-pointer hover:bg-[var(--muted)]/50"
                                >
                                    <span className="flex items-center gap-2.5">
                                        <input
                                            type="checkbox"
                                            checked={isChecked}
                                            disabled={isHome}
                                            onChange={() => toggleAccessSubsidiary(s.id)}
                                            className="rounded border-slate-300"
                                        />
                                        <span className="font-medium text-[var(--foreground)]">
                                            {s.subsidiaryName}
                                        </span>
                                    </span>
                                    {isHome && (
                                        <Badge variant="brand">{t('userGovernance.homeBadge')}</Badge>
                                    )}
                                </label>
                            );
                        })}
                    </div>
                </div>
            </SlideOverDrawer>
        </div>
    );
};

export default UserManagement;
