// Optional member profile fields needed for the OPA state (gender, age, CNSS…)
export const EMPTY_OPA = { address: '', gender: '', birthYear: '', cin: '', profession: '', cnssAffiliated: '', socialCoverage: '', affiliationNumber: '', isLegalEntity: '', electionYear: '' };

export const opaFromMember = (m: any) => ({
  address: m.address || '', gender: m.gender || '', birthYear: m.birthYear ? String(m.birthYear) : '', cin: m.cin || '',
  profession: m.profession || '', electionYear: m.electionYear ? String(m.electionYear) : '',
  cnssAffiliated: m.cnssAffiliated == null ? '' : String(m.cnssAffiliated),
  socialCoverage: m.socialCoverage || '', affiliationNumber: m.affiliationNumber || '',
  isLegalEntity: m.isLegalEntity == null ? '' : String(m.isLegalEntity),
});

export function MemberOpaFields({ form, setForm, isAr, board }: { form: any; setForm: (f: any) => void; isAr: boolean; board?: boolean }) {
  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });
  const yesNo = <><option value="">—</option><option value="true">{isAr ? 'نعم' : 'Oui'}</option><option value="false">{isAr ? 'لا' : 'Non'}</option></>;
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label className="label">{isAr ? 'الجنس' : 'Genre'}</label>
        <select data-field="memberGender" className="input" value={form.gender} onChange={set('gender')}>
          <option value="">—</option><option value="M">{isAr ? 'ذكر' : 'Homme'}</option><option value="F">{isAr ? 'أنثى' : 'Femme'}</option>
        </select>
      </div>
      <div>
        <label className="label">{isAr ? 'سنة الازدياد' : 'Année de naissance'}</label>
        <input className="input" type="number" min="1900" max="2100" value={form.birthYear} onChange={set('birthYear')} />
      </div>
      <div>
        <label className="label">{isAr ? 'رقم البطاقة الوطنية للتعريف الإلكترونية' : 'CNIE'}</label>
        <input data-field="memberCin" className="input" value={form.cin} onChange={set('cin')} />
      </div>
      <div className="col-span-2">
        <label className="label">{isAr ? 'العنوان' : 'Adresse'}</label>
        <input data-field="memberAddress" className="input" value={form.address} onChange={set('address')} />
      </div>
      <div>
        <label className="label">{isAr ? 'المهنة' : 'Profession'}</label>
        <input className="input" value={form.profession} onChange={set('profession')} />
      </div>
      <div>
        <label className="label">{isAr ? 'منخرط في CNSS/CNOPS' : 'Affilié à la CNSS/CNOPS'}</label>
        <select className="input" value={form.cnssAffiliated} onChange={set('cnssAffiliated')}>{yesNo}</select>
      </div>
      {form.cnssAffiliated === 'true' && (<>
        <div>
          <label className="label">{isAr ? 'الجهة' : 'Organisme'}</label>
          <select className="input" value={form.socialCoverage} onChange={set('socialCoverage')}>
            <option value="">—</option><option value="CNSS">CNSS</option><option value="CNOPS">CNOPS</option>
          </select>
        </div>
        <div>
          <label className="label">{isAr ? 'رقم الانخراط' : "N° d'affiliation"}</label>
          <input className="input" value={form.affiliationNumber} onChange={set('affiliationNumber')} />
        </div>
      </>)}
      <div>
        <label className="label">{isAr ? 'شخص معنوي' : 'Personne morale'}</label>
        <select className="input" value={form.isLegalEntity} onChange={set('isLegalEntity')}>{yesNo}</select>
      </div>
      {board && (
        <div>
          <label className="label">{isAr ? 'سنة الانتخاب' : "Année d'élection"}</label>
          <input className="input" type="number" min="1900" max="2100" value={form.electionYear} onChange={set('electionYear')} />
        </div>
      )}
    </div>
  );
}
