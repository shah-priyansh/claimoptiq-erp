// Default content for First Care Consultancy's 7-page Hospital Proposal PDF.
// All text fields can be overridden globally in SiteSetting (`proposal_defaults`)
// or per-proposal in the Proposal Builder UI.

const DEFAULT_OUR_SERVICES = [
  {
    title: 'Cashless Tie-up (Empanelment with Insurance Companies)',
    description: 'Facilitating seamless empanelment processes to enable cashless treatment options.',
  },
  {
    title: 'Corporate Tie-up',
    description: 'Establishing partnerships with corporate entities for healthcare services.',
  },
  {
    title: 'TPA Desk (Cashless and Reimbursement Claims)',
    description: 'Managing Third-Party Administrator (TPA) interactions for efficient claim processing.',
  },
  {
    title: 'Hospital Advisory and Consultant Service',
    description: 'Assistance with infrastructure planning, department layout, workflow design, and regulatory readiness. Complete support in acquiring essential licenses.',
  },
  {
    title: 'NABH Consultancy',
    description: 'Assisting hospitals in achieving National Accreditation Board for Hospitals & Healthcare Providers (NABH) accreditation.',
  },
  {
    title: 'Insurance Policy Provision',
    description: 'Offering a variety of insurance policies to cater to diverse needs.',
  },
  {
    title: 'Wealth Planner Services',
    description: 'Providing financial planning services as an AMFI-registered mutual fund distributor.',
  },
];

const DEFAULT_IMPORTANT_NOTES = [
  {
    title: 'Modifications to Agreement',
    description: 'Any changes to the terms outlined above must be mutually agreed upon by all involved parties and documented in writing.',
  },
  {
    title: 'Authorization Requirements',
    description: "Processing of cashless tie-ups necessitates the use of the hospital's official stamp or written authorization from the hospital's designated authority.",
  },
  {
    title: 'Liability Disclaimer',
    description: 'First Care Consultancy shall not be held liable for claim denials or pre-authorization refusals by insurance companies or TPAs, including those due to policy exclusions or other reasons beyond our control.',
  },
  {
    title: 'Claim Payment Disclaimer',
    description: 'While we commit to regular follow-ups on claims, we do not guarantee claim payments and are not responsible for any deductions during patient admission or final settlement.',
  },
  {
    title: 'Legal Responsibility',
    description: 'First Care Consultancy disclaims any responsibility for legal allegations or charges brought forth by insurance companies during or after the cashless tie-up process.',
  },
];

const DEFAULT_OPERATIONAL_REQUIREMENTS = [
  'The hospital shall provide official access credentials (including authorized email ID and necessary login details) strictly for empanelment and TPA desk processing purposes.',
  "The consultancy is authorized to use the hospital's official letterhead and stamp solely for documentation, submission, and coordination related to empanelment and insurance processes.",
  'All shared data, credentials, and documents will be handled with strict confidentiality and used exclusively for professional services.',
  'The hospital remains solely responsible for the accuracy, authenticity, and compliance of all documents and information provided.',
  'First Care Consultancy shall not be held liable for any legal consequences arising due to incorrect information, misrepresentation, or non-compliance by the hospital or any third party.',
];

const DEFAULT_VENTURES = [
  'Aagney Hospital',
  'Aarushi Orthopedic Hospital',
  'Aastha Hospital And Diagnostic Center',
  'Accura Eye Care',
  'Akshar Eye Hospital',
  'Amrutam Hospital',
  'Anand Hospital',
  'Ananta Hospital',
  'Baby Care Children Hospital',
  'Basil Onco Care',
  'Birth Beyond Hospital',
  'Capital Hospital',
  'Care And Cure Hospital',
  'Deepak Ent Hospital',
  'Dhruv Orthopaedic & Surgical Hospital',
  'Dhwani Hospital And Iccu',
  'Dhrasti Eye Hospital',
  'Elegince Woman Care',
  'Florence Hospital',
  'Garv Gynec Hospital - Himmat Nagar',
  'Garvit Ent Hospital',
  'Ghelani Retina Hospital',
  'Glorious Hospital',
  'Gopi Hospital',
  'Harshal Surgical Hospital',
  'Icon Plus Hospital',
  'Jivani Hospital',
  'Kamla Hospital',
  'Kiaan Children Hospital',
  'Kokilaben Orthopedic Hospital - Vadodara',
  'Krishiv Hospital',
  'Krupa Hospital',
  'Laser Ent Hospital',
  'Dr. Lakdawala Eye Hospital',
  'Lilaba Hospital',
  'Mantra Hospital',
  'Mediwise Hospital',
  'Naari Hospital - Amreli',
  'Nexus Ortho Care',
  'Nilkanth Arogyadham',
  'Nilkanth Hospital',
  'Nilkanth Kidney Hospital',
  'Niramay Multispeciality Hospital',
  'Niramay Surgical Hospital',
  'Nitya Hospital',
  'Ortho Plus Hospital (Ahemdavad)',
  'Pahal Hospital',
  'Pooja Hospital',
  'Prisha Hospital',
  'Rang Krupa Hospital',
  'Sadbhavna Hospital',
  'Safal Krishna Hospital',
  'Sahaj Hospital',
  'Samved Hospital',
  'Sani Children Hospital',
  'Sanjeevni Hospital',
  'Sarang Hospital',
  'Satyam Hospital',
  'Shani Children Hospital',
  'Shishu Hospital',
  'Shiv Orthopaedic Hospital',
  'Shivaay Hospital',
  'Shree Hospital',
  'Shreeji Hospital',
  'Shrizee Hospital',
  'Siddhi Vinayak Hospital',
  'Sparsh Multispeciality Hospital (Varachha)',
  'Tejani Hospital',
  'Trinity Hospital (Athwagate)',
  'Trinity Hospital (Station)',
  'Vijya Laxmi Hospital',
  'Vedam Gastro Hospital',
  'Velocity Hospital',
  'Vihaan Hospital - Deesa',
];

const DEFAULT_PROPOSAL_TEMPLATE = {
  companyBrandFirst: 'First Care',
  companyBrandSecond: 'Consultancy',
  companySubtitle: 'Healthcare & Claims Specialists',
  companyTagline: 'Helping Hospitals Grow With Better Care',
  companyAddressLine1: 'G-13. Nishal Center, Near Nishal Circle,',
  companyAddressLine2: 'Pal, Surat, Gujarat 394510',
  companyEmail: 'firstcareconsultancy.surat@gmail.com',
  companyWebsite: 'www.firstcareconsultancy.in',
  companyPhone: '+91 93764 67973',
  established: '2021',
  location: 'Surat, Gujarat',
  aboutUs:
    'First Care Consultancy is a leading healthcare services provider in Surat, offering a wide range of solutions tailored to the needs of hospitals, healthcare institutions, and individuals. Our expertise spans financial advisory, insurance solutions, and product distribution consultancy, ensuring comprehensive support for our clients.',
  ourServices: DEFAULT_OUR_SERVICES,
  ourVision:
    'To be a leading consulting firm operating across India—delivering exceptional value to clients, employing top-tier professionals, and nurturing a strong, spirited organizational culture.',
  ourMission:
    'To create and implement tailored solutions that precisely address client needs and deliver measurable, impactful results.',
  ourTeam:
    'Our team comprises seasoned professionals with over 10 years of experience in the healthcare industry. Their backgrounds in insurance TPA sectors have endowed them with in-depth knowledge of claims procedures, insurance partnerships, and fraud investigations, enabling us to offer unparalleled consultancy services to the hospital industry.',
  importantNotes: DEFAULT_IMPORTANT_NOTES,
  operationalRequirements: DEFAULT_OPERATIONAL_REQUIREMENTS,
  venturesHeading: 'Our Successful Ventures',
  venturesIntro: 'A summary of our most recent and exciting projects can be found below:',
  venturesSubheading: '(Insurance Companies Tie-up / TPA Desk / NABH / Govt. Yojana Tie-up)',
  ventures: DEFAULT_VENTURES,
  signatoryName: 'Mr. Fenil Panwala',
  signatoryTitle: 'Founder & CEO',
  signatoryCompany: 'First Care Consultancy',
  signatoryPhone: '+91 93764 67973',
  // Payment terms defaults
  empanelmentApplicationFee: 100000,
  empanelmentPaymentDays: 2,
  monthlyDueDay: 7,
  retractionChargePercent: 50,
  lateFeePercent: 2,
};

module.exports = {
  DEFAULT_OUR_SERVICES,
  DEFAULT_IMPORTANT_NOTES,
  DEFAULT_OPERATIONAL_REQUIREMENTS,
  DEFAULT_VENTURES,
  DEFAULT_PROPOSAL_TEMPLATE,
};
