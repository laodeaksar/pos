import * as stylex from '@stylexjs/stylex';
import { useState } from 'react';
import {
  Calendar,
  Card,
  Checkbox,
  NumberInput,
  PasswordInput,
  PhoneInput,
  SearchInput,
  Select,
  TextInput,
  Toggle,
  ToggleField,
  getLocalTodayDateKey,
  useToast,
} from '@/components/ui';
import { designSystemStyles as styles } from '@/styles/controls/misc';
import { u } from '@/styles/utilities';

export interface FormsSectionProps {
  visibleIds: Set<string>;
}

export function FormsSection({ visibleIds }: FormsSectionProps) {
  const { showToast } = useToast();

  // Stateful sandbox values
  const [productName, setProductName] = useState('Kopi Susu Gula Aren 250 ml');
  const [invalidCode, setInvalidCode] = useState('A');
  const [priceValue, setPriceValue] = useState<number | ''>(15000);
  const [discountPercent, setDiscountPercent] = useState<number | ''>(10);
  const [phoneValue, setPhoneValue] = useState('0812-3456-7890');
  const [passwordValue, setPasswordValue] = useState('rahasia123');
  const [strongPasswordValue, setStrongPasswordValue] = useState('Toko2026!');
  const [pinValue, setPinValue] = useState('123456');

  const [searchValue, setSearchValue] = useState('');
  const [categoryValue, setCategoryValue] = useState('minuman');
  const [dateValue, setDateValue] = useState(() => getLocalTodayDateKey());
  const [checkedPrimary, setCheckedPrimary] = useState(true);
  const [checkedSecondary, setCheckedSecondary] = useState(false);
  const [toggleInline, setToggleInline] = useState(true);
  const [wholesaleFlag, setWholesaleFlag] = useState(true);
  const [taxFlag, setTaxFlag] = useState(false);

  return (
    <>
      {visibleIds.has('input-teks') && (
        <div id="input-teks" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Input Teks, Angka, Telepon & Sandi"
            subtitle="Semua kontrol input aktif secara penuh—coba ketik angka, nomor telepon Indonesia, indikator kekuatan kata sandi, dan mode PIN."
          >
            <div {...stylex.props(styles.twoColGrid)}>
              <TextInput
                label="Nama Produk"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                helperText="Gunakan nama yang singkat dan mudah dikenali kasir."
              />

              <TextInput
                label="Contoh Validasi Galat"
                required
                value={invalidCode}
                onChange={(e) => setInvalidCode(e.target.value)}
                error={invalidCode.trim().length < 3 ? 'SKU minimal 3 karakter.' : undefined}
              />

              <NumberInput
                label="Harga Jual"
                prefixText="Rp"
                value={priceValue}
                onValueChange={setPriceValue}
                helperText="Otomatis diformat ribuan Indonesia saat diketik."
              />

              <NumberInput
                label="Diskon Persentase"
                suffixText="%"
                value={discountPercent}
                onValueChange={setDiscountPercent}
                helperText="Mendukung prefiks maupun sufiks satuan."
              />

              <PhoneInput
                label="Nomor Telepon / WhatsApp"
                value={phoneValue}
                onValueChange={setPhoneValue}
                helperText="Menyaring karakter non-telepon dan mendukung format +62 atau 08."
              />

              <PasswordInput
                label="Kata Sandi Standar"
                value={passwordValue}
                onChange={(e) => setPasswordValue(e.target.value)}
                helperText="Dilengkapi tombol tampilkan/sembunyikan berbasis IconButton."
              />

              <PasswordInput
                label="Kata Sandi + Meter & Popover Syarat"
                strengthMeter
                value={strongPasswordValue}
                onChange={(e) => setStrongPasswordValue(e.target.value)}
                helperText="Fokuskan input untuk melihat popover syarat kekuatan sandi di atas bidang."
              />

              <PasswordInput
                label="PIN Buka Cepat (6 digit)"
                pin
                monospace
                inputMode="numeric"
                maxLength={6}
                value={pinValue}
                onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
                helperText="Menggunakan masker CSS agar browser tidak menawarkan simpan sandi."
              />
            </div>
          </Card>
        </div>
      )}

      {visibleIds.has('input-seleksi') && (
        <div id="input-seleksi" {...stylex.props(styles.sectionAnchor)}>
          <Card
            title="Pencarian, Select, Kalender & Saklar"
            subtitle="Kontrol filter katalog, pilihan dropdown kustom, pemilih tanggal lokal, checkbox, dan saklar pengaturan."
          >
            <div data-sx="space-y-4">
              <div {...stylex.props(styles.twoColGrid)}>
                <div data-sx="space-y-1.5">
                  <span {...stylex.props(u.block, u.text_sm, u.font_medium, u.text_base_content)}>
                    SearchInput (Saran + Enter)
                  </span>
                  <SearchInput
                    value={searchValue}
                    onChange={setSearchValue}
                    onSubmitEnter={(q) => {
                      if (q.trim()) showToast(`Enter pencarian: "${q.trim()}"`, 'info');
                    }}
                    placeholder="Ketik Kopi, Beras, atau KOP-250 lalu Enter..."
                    suggestions={[
                      'Kopi Susu Gula Aren Botol 250 ml',
                      'Beras Pulen Premium 5 kg',
                      'Minyak Goreng Pouch 2 Liter',
                      'KOP-250',
                    ]}
                  />
                </div>

                <Select
                  label="Kategori Produk"
                  value={categoryValue}
                  onChange={(e) => setCategoryValue(e.target.value)}
                  options={[
                    { value: 'minuman', label: 'Minuman' },
                    { value: 'sembako', label: 'Sembako' },
                    { value: 'roti', label: 'Roti & Kudapan' },
                    { value: 'kebersihan', label: 'Kebersihan Rumah' },
                  ]}
                  helperText="Dropdown kustom dengan kunci scroll dokumen otomatis."
                />

                <div data-sx="space-y-1.5">
                  <span {...stylex.props(u.block, u.text_sm, u.font_medium, u.text_base_content)}>
                    Calendar (Pemilih Tanggal)
                  </span>
                  <Calendar
                    value={dateValue}
                    onChange={setDateValue}
                    showDayNavigation
                  />
                  <p {...stylex.props(u.text_xs, u.text_base_content_65, u.font_money)}>
                    Terpilih: {dateValue}
                  </p>
                </div>

                <div data-sx="space-y-3">
                  <span {...stylex.props(u.block, u.text_sm, u.font_medium, u.text_base_content)}>
                    Checkbox & Toggle Inline
                  </span>
                  <div {...stylex.props(u.flex_center_y, u.flex_wrap, u.gap_4, u.pt_1)}>
                    <label {...stylex.props(u.inline_flex_center_y, u.gap_2, u.text_sm, u.cursor_pointer)}>
                      <Checkbox
                        checked={checkedPrimary}
                        onChange={(e) => setCheckedPrimary(e.target.checked)}
                      />
                      <span>Aktif di katalog</span>
                    </label>
                    <label {...stylex.props(u.inline_flex_center_y, u.gap_2, u.text_sm, u.cursor_pointer)}>
                      <Checkbox
                        variant="default"
                        checked={checkedSecondary}
                        onChange={(e) => setCheckedSecondary(e.target.checked)}
                      />
                      <span>Cetak otomatis</span>
                    </label>
                    <label {...stylex.props(u.inline_flex_center_y, u.gap_2, u.text_sm, u.cursor_pointer)}>
                      <Toggle
                        checked={toggleInline}
                        onChange={(e) => setToggleInline(e.target.checked)}
                      />
                      <span>Saklar cepat</span>
                    </label>
                  </div>
                </div>
              </div>

              <div {...stylex.props(styles.twoColGrid)}>
                <ToggleField
                  label="Harga Grosir"
                  description="Izinkan kasir beralih antara harga eceran dan grosir di keranjang."
                  checked={wholesaleFlag}
                  onCheckedChange={setWholesaleFlag}
                />
                <ToggleField
                  label="Pajak Transaksi (PPN)"
                  description="Tambahkan perhitungan pajak otomatis pada ringkasan keranjang."
                  checked={taxFlag}
                  onCheckedChange={setTaxFlag}
                />
              </div>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
