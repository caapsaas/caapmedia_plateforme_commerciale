import { getApiErrorMessage } from '../../utils/apiError';
import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Subsidiary, TaxRegime } from '../../types';
import { getTaxRegimes } from '../../services/apiE-commerce/apitaxes';
import { createSubsidiary, deleteSubsidiary, getSubsidiaries, updateSubsidiary, uploadSubsidiaryLogo } from '../../services/apiCommon/apiSubsidiaries';
import { useToast } from '../../context/ToastContext';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import ConfirmationModal from '../common/ConfirmationModal';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import TableSkeleton from '../ui/TableSkeleton';
import ConfigurationSearch from './ConfigurationSearch';
import { getImageUrl } from '../../utils/imageUtils';
import { useI18n } from '../../i18n';
import ErpSelect from '../ui/ErpSelect';

type SubsidiaryForm = {
  subsidiaryName: string;
  address: string;
  phone: string;
  email: string;
  niu: string;
  taxCenter: string;
  taxRegime: string;
  code: string;
  rccm: string;
  legalName: string;
  brandName: string;
  activityLine1: string;
  activityLine2: string;
  documentPhone: string;
  documentEmail: string;
  bankName: string;
  accountNumber: string;
  swiftCode: string;
  shareCapital: number;
  taxRate: number;
  isHeadquarter: boolean;
  expenseBoxUnitLimit: number;
  expenseBoxImprestCeiling: number;
  safeMakerCheckerThreshold: number;
  latitude: string;
  longitude: string;
  geofenceRadius: number;
  maxGpsAccuracyMeters: number;
  attendanceRequirePin: boolean;
  attendanceRequireGeofence: boolean;
  attendanceStartTime: string;
  lateToleranceMinutes: number;
};

const LETTERHEAD_FIELDS = ['legalName', 'brandName', 'activityLine1', 'activityLine2', 'documentPhone', 'documentEmail'] as const;
// Mêmes bornes que les DTO du backend (subsidiaries.controller.ts).
const LETTERHEAD_MAX_LENGTH: Record<(typeof LETTERHEAD_FIELDS)[number], number> = {
  legalName: 255, brandName: 120, activityLine1: 160, activityLine2: 160, documentPhone: 100, documentEmail: 255,
};

const EMPTY_FORM: SubsidiaryForm = {
  subsidiaryName: '', address: '', phone: '', email: '', niu: '', taxCenter: '', taxRegime: '', code: '', rccm: '',
  legalName: '', brandName: '', activityLine1: '', activityLine2: '', documentPhone: '', documentEmail: '',
  bankName: '', accountNumber: '', swiftCode: '', shareCapital: 0, taxRate: 0.3,
  isHeadquarter: false,
  expenseBoxUnitLimit: 50000,
  expenseBoxImprestCeiling: 250000,
  safeMakerCheckerThreshold: 0,
  latitude: '',
  longitude: '',
  geofenceRadius: 150,
  maxGpsAccuracyMeters: 200,
  attendanceRequirePin: false,
  attendanceRequireGeofence: false,
  attendanceStartTime: '08:30',
  lateToleranceMinutes: 15,
};

const SubsidiaryManagement: React.FC = () => {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Subsidiary | null>(null);
  const [deleting, setDeleting] = useState<Subsidiary | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<SubsidiaryForm>(EMPTY_FORM);
  const [logo, setLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [gpsAccuracyHint, setGpsAccuracyHint] = useState<number | null>(null);

  const { data: subsidiaries = [], isLoading } = useQuery<Subsidiary[]>({
    queryKey: ['subsidiaries'],
    queryFn: getSubsidiaries,
  });
  const { data: taxRegimes = [] } = useQuery<TaxRegime[]>({
    queryKey: ['tax-regimes'],
    queryFn: getTaxRegimes,
  });
  useEffect(() => {
    if (!logo) { setLogoPreview(null); return; }
    const previewUrl = URL.createObjectURL(logo);
    setLogoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [logo]);
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return subsidiaries;
    return subsidiaries.filter((item) => [item.subsidiaryName, item.email, item.address, item.phone, item.niu, item.taxCenter, item.rccm]
      .some((value) => value?.toLocaleLowerCase().includes(term)));
  }, [subsidiaries, search]);
  const { pageItems: pageSubsidiaries, meta: subsidiariesMeta, setPage } = useClientPagination(filtered);

  const closeForm = () => {
    setFormOpen(false); setEditing(null); setLogo(null); setFormError(''); setGpsAccuracyHint(null); setForm(EMPTY_FORM);
  };
  const openCreate = () => { closeForm(); setFormOpen(true); };
  const openEdit = (item: Subsidiary) => {
    setEditing(item);
    setForm({
      subsidiaryName: item.subsidiaryName || item.name || '', address: item.address || '',
      phone: item.phone || '', email: item.email || '', niu: item.niu || '',
      taxCenter: item.taxCenter || '', taxRegime: item.taxRegime || '', code: item.code || '', rccm: item.rccm || '',
      legalName: item.legalName || '', brandName: item.brandName || '', activityLine1: item.activityLine1 || '', activityLine2: item.activityLine2 || '', documentPhone: item.documentPhone || '', documentEmail: item.documentEmail || '',
      bankName: item.bankName || item.bankDetails?.bankName || '', accountNumber: item.accountNumber || item.bankDetails?.accountNumber || '',
      swiftCode: item.swiftCode || item.bankDetails?.swift || '', shareCapital: Number(item.shareCapital || 0),
      taxRate: Number(item.taxRate ?? 0.3), isHeadquarter: !!item.isHeadquarter,
      expenseBoxUnitLimit: Number(item.expenseBoxUnitLimit ?? 50000),
      expenseBoxImprestCeiling: Number(item.expenseBoxImprestCeiling ?? 250000),
      safeMakerCheckerThreshold: Number(item.safeMakerCheckerThreshold ?? 0),
      latitude: item.latitude != null ? String(item.latitude) : '',
      longitude: item.longitude != null ? String(item.longitude) : '',
      geofenceRadius: Number(item.geofenceRadius ?? 150),
      maxGpsAccuracyMeters: Number(item.maxGpsAccuracyMeters ?? 200),
      attendanceRequirePin: !!item.attendanceRequirePin,
      attendanceRequireGeofence: !!item.attendanceRequireGeofence,
      attendanceStartTime: item.attendanceStartTime || '08:30',
      lateToleranceMinutes: Number(item.lateToleranceMinutes ?? 15),
    });
    setLogo(null); setFormError(''); setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      // Code vide : le serveur le déduit du nom à la création.
      const lat = form.latitude.trim() === '' ? null : Number(form.latitude);
      const lng = form.longitude.trim() === '' ? null : Number(form.longitude);
      const payload = {
        ...form,
        code: form.code || undefined,
        latitude: Number.isFinite(lat as number) ? lat : null,
        longitude: Number.isFinite(lng as number) ? lng : null,
        geofenceRadius: Number(form.geofenceRadius) || 150,
        maxGpsAccuracyMeters: Number(form.maxGpsAccuracyMeters) || 200,
        lateToleranceMinutes: Number(form.lateToleranceMinutes) || 0,
      };
      const saved = editing
        ? await updateSubsidiary(editing.id, payload)
        : await createSubsidiary(payload);
      if (!logo) return saved;
      try {
        return await uploadSubsidiaryLogo(saved.id, logo);
      } catch (error) {
        if (!editing) {
          const wrapped = new Error('La filiale a été créée mais le logo n’a pas pu être envoyé.') as Error & { createdSubsidiary?: Subsidiary };
          wrapped.createdSubsidiary = saved;
          throw wrapped;
        }
        throw error;
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['subsidiaries'] });
      void queryClient.invalidateQueries({ queryKey: ['tax-settings'] });
      toast.success('Filiale enregistrée', 'Les informations de la filiale ont été enregistrées.');
      closeForm();
    },
    onError: (error) => {
      const createdSubsidiary = (error as Error & { createdSubsidiary?: Subsidiary }).createdSubsidiary;
      if (createdSubsidiary) {
        setEditing(createdSubsidiary);
        void queryClient.invalidateQueries({ queryKey: ['subsidiaries'] });
        setFormError('La filiale a été créée, mais le logo n’a pas pu être envoyé. Réessayez l’envoi du logo.');
        return;
      }
      setFormError(getApiErrorMessage(error, 'Enregistrement impossible. Vérifiez les champs et réessayez.'));
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSubsidiary(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['subsidiaries'] });
      toast.success('Filiale supprimée', 'La filiale a été supprimée.');
      setDeleting(null);
    },
    onError: () => toast.error('Suppression impossible', 'Vérifiez que la filiale ne contient plus de données rattachées.'),
  });

  const setField = <K extends keyof SubsidiaryForm>(key: K, value: SubsidiaryForm[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault(); setFormError(''); saveMutation.mutate();
  };

  return (
    <section className="rounded-[var(--radius-md)] bg-white p-6 border border-[var(--border)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-base font-semibold text-slate-900">Gestion des filiales</h3><p className="mt-1 text-sm text-slate-500">Coordonnées, informations administratives et identité visuelle.</p></div>
        <button onClick={openCreate} className="flex items-center gap-2 rounded-md bg-[#c6e911] px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-[#adc40f]"><IconPlus className="h-4 w-4" />Nouvelle filiale</button>
      </div>
      <ConfigurationSearch value={search} onChange={setSearch} placeholder="Rechercher une filiale..." />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm text-slate-600">
          <thead className="bg-slate-50 text-xs uppercase text-slate-700"><tr><th className="px-4 py-3">Logo</th><th className="px-4 py-3">Filiale</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Téléphone</th><th className="px-4 py-3">Ville / adresse</th><th className="px-4 py-3 text-center">Actions</th></tr></thead>
          <tbody>
            {isLoading ? <TableSkeleton rows={5} columns={6} /> : filtered.length === 0 ? <tr><td colSpan={6}><EmptyState icon="inbox" title="Aucune filiale" description={search ? 'Aucun résultat pour cette recherche.' : 'Créez la première filiale.'} /></td></tr> : pageSubsidiaries.map((item) => (
              <tr key={item.id} className="border-b hover:bg-slate-50">
                <td className="px-4 py-3"><div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded border bg-slate-50">{item.logoSvg ? <img src={getImageUrl(item.logoSvg)} alt={`Logo ${item.subsidiaryName}`} className="h-full w-full object-contain" /> : <span className="text-xs text-slate-400">—</span>}</div></td>
                <td className="px-4 py-3 font-semibold text-slate-800">{item.subsidiaryName || item.name}{item.isHeadquarter && <span className="ml-2 rounded bg-slate-100 px-2 py-1 text-xs">Siège</span>}</td>
                <td className="px-4 py-3">{item.email}</td><td className="px-4 py-3">{item.phone}</td><td className="px-4 py-3">{item.address}</td>
                <td className="px-4 py-3 text-center"><button onClick={() => openEdit(item)} className="mr-1 rounded-full p-2 text-slate-500 hover:bg-blue-100 hover:text-blue-600" aria-label="Modifier"><IconEdit className="h-5 w-5" /></button><button onClick={() => setDeleting(item)} className="rounded-full p-2 text-slate-500 hover:bg-red-100 hover:text-red-600" aria-label="Supprimer"><IconDelete className="h-5 w-5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination meta={subsidiariesMeta} onPageChange={setPage} />

      {formOpen && <div className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4" onClick={closeForm}>
        <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-xl" onClick={(event) => event.stopPropagation()}>
          <form onSubmit={handleSubmit}>
            <div className="border-b p-6"><h3 className="text-xl font-bold text-slate-800">{editing ? 'Modifier la filiale' : 'Créer une filiale'}</h3></div>
            <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2">
              {([
                ['subsidiaryName', 'Nom de la filiale', ''], ['email', 'Email', ''], ['phone', 'Téléphone', ''], ['address', 'Adresse', ''],
                ['niu', t('subsidiaryCameroon.niu'), t('subsidiaryCameroon.niuPlaceholder')], ['rccm', 'RCCM', ''], ['bankName', 'Banque', ''], ['accountNumber', 'Compte bancaire', ''], ['swiftCode', 'Code SWIFT', ''],
              ] as const).map(([key, label, placeholder]) => <label key={key} className="text-sm font-medium text-slate-700">{label}<input required type={key === 'email' ? 'email' : 'text'} placeholder={placeholder || undefined} value={form[key]} onChange={(event) => setField(key, event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" /> <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>)}
              <fieldset className="md:col-span-2 grid grid-cols-1 gap-4 rounded-lg border border-slate-200 p-4 md:grid-cols-2">
                <legend className="px-1 text-sm font-semibold text-slate-800">{t('subsidiaryLetterhead.title')}</legend>
                <p className="md:col-span-2 text-xs text-slate-500">{t('subsidiaryLetterhead.help')}</p>
                {LETTERHEAD_FIELDS.map((key) => (
                  <label key={key} className="text-sm font-medium text-slate-700">
                    {t(`subsidiaryLetterhead.${key}`)}
                    <input
                      type={key === 'documentEmail' ? 'email' : 'text'}
                      maxLength={LETTERHEAD_MAX_LENGTH[key]}
                      placeholder={t(`subsidiaryLetterhead.${key}Placeholder`)}
                      value={form[key]}
                      onChange={(event) => setField(key, event.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                    />
                  </label>
                ))}
              </fieldset>
              <label className="text-sm font-medium text-slate-700">
                {t('taxConfig.subsidiaryCode')}
                <input
                  type="text"
                  pattern="[A-Z0-9]{2,5}"
                  maxLength={5}
                  title={t('taxConfig.subsidiaryCodeHelp')}
                  placeholder={t('taxConfig.subsidiaryCodeAuto')}
                  value={form.code}
                  onChange={(event) => setField('code', event.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                {t('subsidiaryCameroon.taxCenter')}
                <input
                  type="text"
                  placeholder={t('subsidiaryCameroon.taxCenterPlaceholder')}
                  value={form.taxCenter}
                  onChange={(event) => setField('taxCenter', event.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
                />
              </label>
              <div className="text-sm font-medium text-slate-700">
                <label className="block">{t('subsidiaryCameroon.taxRegime')}</label>
                <ErpSelect
                  value={form.taxRegime}
                  onChange={(value) => setField('taxRegime', value)}
                  size="md"
                  className="mt-1 w-full font-normal"
                  ariaLabel={t('subsidiaryCameroon.taxRegime')}
                  options={[
                    { value: '', label: t('taxConfig.undefined') },
                    ...taxRegimes
                      .filter((regime) => regime.isActive || regime.code === form.taxRegime)
                      .map((regime) => ({ value: regime.code, label: regime.name })),
                  ]}
                />
              </div>
              <label className="text-sm font-medium text-slate-700">Capital social (FCFA)<input required min="0" type="number" value={form.shareCapital} onChange={(event) => setField('shareCapital', Number(event.target.value))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" /> <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
              <label className="text-sm font-medium text-slate-700">Taux IS (%)<input required min="0" max="100" step="0.01" type="number" value={form.taxRate * 100} onChange={(event) => setField('taxRate', Number(event.target.value) / 100)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm font-medium text-slate-700">{t('subsidiaryThresholds.expenseBoxUnitLimit')}<input min="0" type="number" value={form.expenseBoxUnitLimit} onChange={(event) => setField('expenseBoxUnitLimit', Number(event.target.value))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm font-medium text-slate-700">{t('subsidiaryThresholds.expenseBoxImprestCeiling')}<input min="0" type="number" value={form.expenseBoxImprestCeiling} onChange={(event) => setField('expenseBoxImprestCeiling', Number(event.target.value))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm font-medium text-slate-700">{t('subsidiaryThresholds.safeMakerCheckerThreshold')}<input min="0" type="number" value={form.safeMakerCheckerThreshold} onChange={(event) => setField('safeMakerCheckerThreshold', Number(event.target.value))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <div className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Pointage sécurisé & géofencing</p>
                    <p className="text-xs text-slate-500">Coordonnées GPS du site, rayon autorisé et règles de retard/PIN.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!navigator.geolocation) return;
                      navigator.geolocation.getCurrentPosition(
                        (pos) => {
                          const acc = Math.round(pos.coords.accuracy);
                          setGpsAccuracyHint(acc);
                          setForm((prev) => ({
                            ...prev,
                            latitude: pos.coords.latitude.toFixed(6),
                            longitude: pos.coords.longitude.toFixed(6),
                          }));
                          if (acc > 150) {
                            toast.warning(
                              'Position imprécise (PC)',
                              `Précision détectée ±${acc} m. Pour un centre exact, utilisez plutôt un téléphone sur place ou copiez les coordonnées Google Maps.`,
                            );
                          } else {
                            toast.success('Position GPS détectée', `Coordonnées appliquées (±${acc} m).`);
                          }
                        },
                        undefined,
                        { enableHighAccuracy: true, timeout: 10000 },
                      );
                    }}
                    className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Utiliser ma position actuelle
                  </button>
                </div>
                {gpsAccuracyHint != null && (
                  <p
                    className={`text-xs rounded-[var(--radius-sm)] px-3 py-2 border ${
                      gpsAccuracyHint > 150
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    {gpsAccuracyHint > 150
                      ? `Précision détectée : ±${gpsAccuracyHint} m (typique d’un PC). Vérifiez les coordonnées sur Google Maps ou relevez-les depuis un smartphone sur place.`
                      : `Position capturée avec une précision de ±${gpsAccuracyHint} m.`}
                  </p>
                )}
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                  <label className="text-xs font-medium text-slate-700">Latitude<input type="number" step="0.000001" placeholder="4.051100" value={form.latitude} onChange={(e) => setField('latitude', e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums" /></label>
                  <label className="text-xs font-medium text-slate-700">Longitude<input type="number" step="0.000001" placeholder="9.708500" value={form.longitude} onChange={(e) => setField('longitude', e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums" /></label>
                  <label className="text-xs font-medium text-slate-700">Rayon GPS (m)<input type="number" min="10" max="50000" value={form.geofenceRadius} onChange={(e) => setField('geofenceRadius', Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums" /></label>
                  <label className="text-xs font-medium text-slate-700">Précision GPS max (m)<input type="number" min="20" max="2000" value={form.maxGpsAccuracyMeters} onChange={(e) => setField('maxGpsAccuracyMeters', Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums" /></label>
                  <label className="text-xs font-medium text-slate-700">Heure début (HH:mm)<input type="time" value={form.attendanceStartTime} onChange={(e) => setField('attendanceStartTime', e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums" /></label>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center pt-1">
                  <label className="text-xs font-medium text-slate-700">Tolérance retard (min)<input type="number" min="0" max="120" value={form.lateToleranceMinutes} onChange={(e) => setField('lateToleranceMinutes', Number(e.target.value))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums" /></label>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 mt-4"><input type="checkbox" checked={form.attendanceRequirePin} onChange={(e) => setField('attendanceRequirePin', e.target.checked)} />Exiger un code PIN employé</label>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 mt-4"><input type="checkbox" checked={form.attendanceRequireGeofence} onChange={(e) => setField('attendanceRequireGeofence', e.target.checked)} />Bloquer hors du rayon GPS</label>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" checked={form.isHeadquarter} onChange={(event) => setField('isHeadquarter', event.target.checked)} />Cette filiale est le siège</label>
              <label className="text-sm font-medium text-slate-700">Logo (PNG ou JPEG, 5 Mo max)<input type="file" accept="image/png,image/jpeg" onChange={(event) => setLogo(event.target.files?.[0] || null)} className="mt-1 block w-full text-sm" /></label>
              {logo && <div className="flex items-center gap-3 text-sm text-slate-500"><img src={logoPreview || ''} alt="Aperçu du logo" className="h-12 w-12 object-contain" />{logo.name}</div>}
              {formError && <p className="md:col-span-2 rounded bg-red-50 p-3 text-sm text-red-700">{formError}</p>}
            </div>
            <div className="flex justify-end gap-3 border-t bg-slate-50 p-5"><button type="button" onClick={closeForm} className="h-9 rounded-md bg-slate-200 px-4 text-sm">Annuler</button><button disabled={saveMutation.isPending} className="h-9 rounded-md bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-foreground)] disabled:opacity-50">{saveMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}</button></div>
          </form>
        </div>
      </div>}
      {deleting && <ConfirmationModal isOpen onClose={() => setDeleting(null)} onConfirm={() => deleteMutation.mutate(deleting.id)} title="Supprimer la filiale" message={`Confirmez-vous la suppression de ${deleting.subsidiaryName || deleting.name} ? Cette action échouera si des données y sont encore rattachées.`} />}
    </section>
  );
};

export default SubsidiaryManagement;
