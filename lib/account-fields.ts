export const GENDER_OPTIONS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "undisclosed", label: "Undisclosed" },
] as const;

export type GenderValue = (typeof GENDER_OPTIONS)[number]["value"];

export const STAFF_KIND_OPTIONS = [
  { value: "individual", label: "Individual" },
  { value: "company", label: "Company" },
] as const;

export type StaffKind = (typeof STAFF_KIND_OPTIONS)[number]["value"];

export const US_STATES = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "DC", name: "District of Columbia" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
] as const;

export const STATE_CODES = US_STATES.map((state) => state.code) as readonly string[];

export interface ClientDetails {
  name: string;
  firstName: string;
  lastName: string;
  gender: string;
  companyAddress: string;
  phone: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  companyIdentifier?: string;
  taxId?: string;
  billingContactName?: string;
  billingContactEmail?: string;
  billingContactPhone?: string;
}

export const EMPTY_CLIENT_DETAILS: ClientDetails = {
  name: "",
  firstName: "",
  lastName: "",
  gender: "",
  companyAddress: "",
  phone: "",
  contactName: "",
  contactPhone: "",
  contactEmail: "",
};

export interface StaffDetails {
  staffKind: StaffKind;
  companyName: string;
  firstName: string;
  lastName: string;
  middleInitial: string;
  ssn: string;
  tin: string;
  address1: string;
  address2: string;
  city: string;
  state: string;
  zip: string;
}

export const EMPTY_STAFF_DETAILS: StaffDetails = {
  staffKind: "individual",
  companyName: "",
  firstName: "",
  lastName: "",
  middleInitial: "",
  ssn: "",
  tin: "",
  address1: "",
  address2: "",
  city: "",
  state: "",
  zip: "",
};

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export function clientDetailsError(details: ClientDetails): string | null {
  if (details.name.trim().length < 2) return "Company name is required.";
  if (!details.firstName.trim()) return "First name is required.";
  if (!details.lastName.trim()) return "Last name is required.";
  if (!GENDER_OPTIONS.some((option) => option.value === details.gender)) {
    return "Select a gender option.";
  }
  if (!details.companyAddress.trim()) return "Company address is required.";
  if (!details.phone.trim()) return "Phone number is required.";
  if (!details.contactName.trim()) return "Contact person name is required.";
  if (!details.contactPhone.trim()) return "Contact person phone number is required.";
  if (!isEmail(details.contactEmail.trim())) return "Enter a valid contact email address.";
  if (details.billingContactEmail && details.billingContactEmail.trim() && !isEmail(details.billingContactEmail.trim())) {
    return "Enter a valid billing email address.";
  }
  return null;
}

export function staffDetailsError(details: StaffDetails): string | null {
  if (!details.firstName.trim()) return "First name is required.";
  if (!details.lastName.trim()) return "Last name is required.";
  if (details.staffKind === "company" && !details.tin.trim()) {
    return "Company Tax ID Number (TIN) is required for a company.";
  }
  if (details.staffKind === "individual" && !details.ssn.trim()) {
    return "Social Security Number (SSN) is required for an individual.";
  }
  if (!details.address1.trim()) return "Address is required.";
  if (!details.city.trim()) return "City is required.";
  if (!STATE_CODES.includes(details.state)) return "Select a state.";
  if (!/^\d{5}(-\d{4})?$/.test(details.zip.trim())) return "Enter a valid ZIP code.";
  return null;
}

export function normalizeStaffDetails(details: StaffDetails): StaffDetails {
  return {
    ...details,
    companyName: details.staffKind === "company" ? details.companyName.trim() : "",
    firstName: details.firstName.trim(),
    lastName: details.lastName.trim(),
    middleInitial: details.middleInitial.trim(),
    ssn: details.ssn.trim(),
    tin: details.tin.trim(),
    address1: details.address1.trim(),
    address2: details.address2.trim(),
    city: details.city.trim(),
    state: details.state,
    zip: details.zip.trim(),
  };
}

export function normalizeClientDetails(details: ClientDetails): ClientDetails {
  const firstName = details.firstName.trim();
  const lastName = details.lastName.trim();
  return {
    name: details.name.trim(),
    firstName,
    lastName,
    gender: details.gender,
    companyAddress: details.companyAddress.trim(),
    phone: details.phone.trim(),
    contactName: details.contactName.trim() || `${firstName} ${lastName}`.trim(),
    contactPhone: details.contactPhone.trim(),
    contactEmail: details.contactEmail.trim(),
    companyIdentifier: details.companyIdentifier?.trim() || undefined,
    taxId: details.taxId?.trim() || undefined,
    billingContactName: details.billingContactName?.trim() || undefined,
    billingContactEmail: details.billingContactEmail?.trim() || undefined,
    billingContactPhone: details.billingContactPhone?.trim() || undefined,
  };
}
