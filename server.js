import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { randomUUID } from "node:crypto";

const PORT = Number(process.env.PORT || 3000);
const ROOT = join(process.cwd(), "public");
const RUN_ROOT = join(process.cwd(), ".family-ties-runs");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8"
};

const sourcePacket = {
  title: "Whitfield-Hart Demo Source Packet",
  privacy: "Synthetic records created for a demo. No real family data.",
  sources: [
    {
      id: "S-1900-CENSUS",
      title: "1900 Census Extract: Lowell, Massachusetts",
      type: "census",
      text: "Household: Samuel Whitfield, age 32, machinist; Ada Whitfield, age 28; children Martha age 6 and Thomas age 3. Address: Appleton Street, Lowell, Massachusetts. Ada reports both parents born in Vermont."
    },
    {
      id: "S-1893-MARRIAGE",
      title: "Marriage Register: Middlesex County, 1893",
      type: "civil-record",
      text: "Samuel Whitfield, son of Jonah Whitfield and Ruth Bell, married Ada Hart, daughter of Elias Hart and Nora Vale, on 14 Oct 1893 in Lowell, Massachusetts."
    },
    {
      id: "S-1912-CLIPPING",
      title: "Lowell Courier Clipping, 1912",
      type: "newspaper",
      text: "Mrs. Ada Whitfield visited her sister Clara Hart in Burlington after the spring textile strike. Samuel Whitfield continued work at the Merrimack machine shop."
    },
    {
      id: "S-1920-CENSUS",
      title: "1920 Census Extract: Burlington, Vermont",
      type: "census",
      text: "Clara Hart, age 45, schoolteacher, lives with widowed father Elias Hart, age 74. A nephew, Thomas Whitfield, age 23, is listed as a temporary resident."
    },
    {
      id: "S-1938-OBIT",
      title: "Obituary: Elias Hart, 1938",
      type: "obituary",
      text: "Elias Hart, 92, is survived by daughters Ada Whitfield of Lowell and Clara Hart of Burlington, and grandchildren Martha Reed and Thomas Whitfield. His wife Nora Vale Hart died in 1907."
    }
  ]
};

const people = [
  {
    id: "samuel-whitfield",
    name: "Samuel Whitfield",
    type: "person",
    birth: "1868",
    death: "",
    places: ["Lowell Massachusetts"],
    parents: ["Jonah Whitfield", "Ruth Bell"],
    spouses: ["Ada Hart Whitfield"],
    children: ["Martha Whitfield Reed", "Thomas Whitfield"],
    sources: ["S-1900-CENSUS", "S-1893-MARRIAGE", "S-1912-CLIPPING"],
    summary: "Samuel Whitfield was a machinist in Lowell, Massachusetts. The 1893 marriage register names his parents as Jonah Whitfield and Ruth Bell.",
    confidence: "high"
  },
  {
    id: "ada-hart-whitfield",
    name: "Ada Hart Whitfield",
    type: "person",
    birth: "1872",
    death: "",
    places: ["Lowell Massachusetts", "Burlington Vermont"],
    parents: ["Elias Hart", "Nora Vale Hart"],
    spouses: ["Samuel Whitfield"],
    children: ["Martha Whitfield Reed", "Thomas Whitfield"],
    siblings: ["Clara Hart"],
    sources: ["S-1900-CENSUS", "S-1893-MARRIAGE", "S-1912-CLIPPING", "S-1938-OBIT"],
    summary: "Ada Hart Whitfield appears across census, marriage, newspaper, and obituary records. The packet supports her relationship to Samuel Whitfield, Elias Hart, Nora Vale Hart, and Clara Hart.",
    confidence: "high"
  },
  {
    id: "martha-whitfield-reed",
    name: "Martha Whitfield Reed",
    type: "person",
    birth: "1894",
    death: "",
    places: ["Lowell Massachusetts"],
    parents: ["Samuel Whitfield", "Ada Hart Whitfield"],
    spouses: [],
    children: [],
    sources: ["S-1900-CENSUS", "S-1938-OBIT"],
    summary: "Martha is listed as Samuel and Ada's child in 1900 and later appears as Martha Reed in Elias Hart's obituary.",
    confidence: "medium"
  },
  {
    id: "thomas-whitfield",
    name: "Thomas Whitfield",
    type: "person",
    birth: "1897",
    death: "",
    places: ["Lowell Massachusetts", "Burlington Vermont"],
    parents: ["Samuel Whitfield", "Ada Hart Whitfield"],
    spouses: [],
    children: [],
    sources: ["S-1900-CENSUS", "S-1920-CENSUS", "S-1938-OBIT"],
    summary: "Thomas appears as a child in Samuel and Ada's household and later as Elias Hart's grandson or temporary resident in Burlington.",
    confidence: "medium"
  },
  {
    id: "elias-hart",
    name: "Elias Hart",
    type: "person",
    birth: "1846",
    death: "1938",
    places: ["Burlington Vermont"],
    parents: [],
    spouses: ["Nora Vale Hart"],
    children: ["Ada Hart Whitfield", "Clara Hart"],
    sources: ["S-1893-MARRIAGE", "S-1920-CENSUS", "S-1938-OBIT"],
    summary: "Elias Hart is identified as Ada's father in the marriage register and obituary. He lived in Burlington with Clara Hart by 1920.",
    confidence: "high"
  },
  {
    id: "nora-vale-hart",
    name: "Nora Vale Hart",
    type: "person",
    birth: "",
    death: "1907",
    places: ["Burlington Vermont"],
    parents: [],
    spouses: ["Elias Hart"],
    children: ["Ada Hart Whitfield", "Clara Hart"],
    sources: ["S-1893-MARRIAGE", "S-1938-OBIT"],
    summary: "Nora Vale Hart is named as Ada Hart's mother in the marriage register and as Elias Hart's late wife in his obituary.",
    confidence: "medium"
  },
  {
    id: "clara-hart",
    name: "Clara Hart",
    type: "person",
    birth: "1875",
    death: "",
    places: ["Burlington Vermont"],
    parents: ["Elias Hart", "Nora Vale Hart"],
    spouses: [],
    children: [],
    siblings: ["Ada Hart Whitfield"],
    sources: ["S-1912-CLIPPING", "S-1920-CENSUS", "S-1938-OBIT"],
    summary: "Clara Hart is identified as Ada's sister and Elias Hart's daughter. She worked as a schoolteacher in Burlington.",
    confidence: "high"
  },
  {
    id: "jonah-whitfield",
    name: "Jonah Whitfield",
    type: "person",
    birth: "",
    death: "",
    places: [],
    parents: [],
    spouses: ["Ruth Bell"],
    children: ["Samuel Whitfield"],
    sources: ["S-1893-MARRIAGE"],
    summary: "Jonah Whitfield is only named in Samuel Whitfield's marriage register, so the vault marks him as a research lead.",
    confidence: "low"
  },
  {
    id: "ruth-bell",
    name: "Ruth Bell",
    type: "person",
    birth: "",
    death: "",
    places: [],
    parents: [],
    spouses: ["Jonah Whitfield"],
    children: ["Samuel Whitfield"],
    sources: ["S-1893-MARRIAGE"],
    summary: "Ruth Bell is only named in Samuel Whitfield's marriage register, so the vault marks her as a research lead.",
    confidence: "low"
  }
];

const relationships = [
  ["Jonah Whitfield", "Samuel Whitfield", "parent"],
  ["Ruth Bell", "Samuel Whitfield", "parent"],
  ["Elias Hart", "Ada Hart Whitfield", "parent"],
  ["Nora Vale Hart", "Ada Hart Whitfield", "parent"],
  ["Elias Hart", "Clara Hart", "parent"],
  ["Nora Vale Hart", "Clara Hart", "parent"],
  ["Samuel Whitfield", "Martha Whitfield Reed", "parent"],
  ["Ada Hart Whitfield", "Martha Whitfield Reed", "parent"],
  ["Samuel Whitfield", "Thomas Whitfield", "parent"],
  ["Ada Hart Whitfield", "Thomas Whitfield", "parent"],
  ["Samuel Whitfield", "Ada Hart Whitfield", "spouse"],
  ["Elias Hart", "Nora Vale Hart", "spouse"]
];

const places = [
  {
    name: "Lowell Massachusetts",
    summary: "Industrial city connected to the Whitfield household, Samuel's machinist work, and the 1912 clipping.",
    sources: ["S-1900-CENSUS", "S-1912-CLIPPING"]
  },
  {
    name: "Burlington Vermont",
    summary: "Hart family location associated with Elias, Clara, Thomas's temporary residence, and Ada's 1912 visit.",
    sources: ["S-1912-CLIPPING", "S-1920-CENSUS", "S-1938-OBIT"]
  }
];

const events = [
  {
    name: "1893 Marriage of Samuel Whitfield and Ada Hart",
    date: "1893-10-14",
    people: ["Samuel Whitfield", "Ada Hart Whitfield", "Jonah Whitfield", "Ruth Bell", "Elias Hart", "Nora Vale Hart"],
    sources: ["S-1893-MARRIAGE"],
    summary: "The marriage register creates the strongest bridge between the Whitfield and Hart lines."
  },
  {
    name: "1912 Ada Visits Clara in Burlington",
    date: "1912",
    people: ["Ada Hart Whitfield", "Clara Hart", "Samuel Whitfield"],
    sources: ["S-1912-CLIPPING"],
    summary: "The clipping supports the sibling relationship between Ada and Clara."
  },
  {
    name: "1938 Death of Elias Hart",
    date: "1938",
    people: ["Elias Hart", "Ada Hart Whitfield", "Clara Hart", "Martha Whitfield Reed", "Thomas Whitfield", "Nora Vale Hart"],
    sources: ["S-1938-OBIT"],
    summary: "The obituary confirms descendants and records Nora Vale Hart's earlier death."
  }
];

const demoFamilies = {
  "whitfield-hart-demo": {
    id: "whitfield-hart-demo",
    label: "Whitfield-Hart",
    shortLabel: "Mill town family",
    description: "Synthetic family-history packet with census, marriage, clipping, and obituary evidence.",
    privacy: sourcePacket.privacy,
    defaultPerson: "Ada Hart Whitfield",
    startPeople: ["Ada Hart Whitfield", "Samuel Whitfield"],
    futureQuestions: [
      "Find independent records for Jonah Whitfield and Ruth Bell.",
      "Confirm whether Martha Whitfield Reed's married surname appears in a marriage record.",
      "Add a Q&A layer by indexing this vault from a separate retrieval app."
    ],
    sourcePacket,
    people,
    relationships,
    places,
    events
  },
  "windsor-lineage-demo": {
    id: "windsor-lineage-demo",
    label: "British Royal Family",
    shortLabel: "Windsor lineage",
    description: "Public-history style packet that shows a deeper, multi-generation royal line.",
    privacy: "Public figures summarized from demo-safe public-history extracts.",
    defaultPerson: "Charles III",
    startPeople: ["Charles III", "William, Prince of Wales", "Queen Elizabeth II"],
    futureQuestions: [
      "Add collateral lines for Princess Anne, Prince Andrew, and Prince Edward.",
      "Separate constitutional succession notes from biographical family notes.",
      "Attach stronger source metadata for reign dates, titles, and residence changes."
    ],
    sourcePacket: {
      title: "House of Windsor Public-History Demo Packet",
      privacy: "Public figures summarized from demo-safe public-history extracts.",
      sources: [
        {
          id: "S-WINDSOR-1936-ACCESSION",
          title: "Royal Almanac Extract: George VI Accession",
          type: "reference",
          text: "George VI, second son of George V and Queen Mary, became king in 1936. His consort was Elizabeth Bowes-Lyon, later Queen Elizabeth The Queen Mother."
        },
        {
          id: "S-WINDSOR-1947-MARRIAGE",
          title: "Marriage Notice: Elizabeth and Philip, 1947",
          type: "newspaper",
          text: "Princess Elizabeth married Philip Mountbatten at Westminster Abbey in 1947. The notice identifies Elizabeth as daughter of George VI and Elizabeth Bowes-Lyon."
        },
        {
          id: "S-WINDSOR-1948-BIRTH",
          title: "Birth Bulletin: Prince Charles, 1948",
          type: "court-circular",
          text: "Prince Charles was born at Buckingham Palace in 1948, the first child of Princess Elizabeth and Prince Philip."
        },
        {
          id: "S-WALES-1982-BIRTH",
          title: "Birth Bulletin: Prince William, 1982",
          type: "court-circular",
          text: "Prince William was born in 1982, elder son of Charles, Prince of Wales, and Diana, Princess of Wales."
        },
        {
          id: "S-WALES-2011-MARRIAGE",
          title: "Marriage Notice: William and Catherine, 2011",
          type: "newspaper",
          text: "Prince William married Catherine Middleton in 2011. The couple later became Prince and Princess of Wales."
        },
        {
          id: "S-WALES-CHILDREN",
          title: "Royal Household Family Summary: Wales Children",
          type: "official-summary",
          text: "The Prince and Princess of Wales have three children: Prince George, Princess Charlotte, and Prince Louis."
        }
      ]
    },
    people: [
      { id: "george-v", name: "George V", type: "person", birth: "1865", death: "1936", places: ["London England"], parents: [], spouses: ["Queen Mary"], children: ["George VI"], sources: ["S-WINDSOR-1936-ACCESSION"], summary: "George V anchors the older generation of this public-history demo packet.", confidence: "medium" },
      { id: "queen-mary", name: "Queen Mary", type: "person", birth: "1867", death: "1953", places: ["London England"], parents: [], spouses: ["George V"], children: ["George VI"], sources: ["S-WINDSOR-1936-ACCESSION"], summary: "Queen Mary is included as George VI's mother in the lineage packet.", confidence: "medium" },
      { id: "george-vi", name: "George VI", type: "person", birth: "1895", death: "1952", places: ["London England"], parents: ["George V", "Queen Mary"], spouses: ["Elizabeth Bowes-Lyon"], children: ["Queen Elizabeth II"], sources: ["S-WINDSOR-1936-ACCESSION", "S-WINDSOR-1947-MARRIAGE"], summary: "George VI connects the earlier House of Windsor generation to Queen Elizabeth II.", confidence: "high" },
      { id: "elizabeth-bowes-lyon", name: "Elizabeth Bowes-Lyon", type: "person", birth: "1900", death: "2002", places: ["London England"], parents: [], spouses: ["George VI"], children: ["Queen Elizabeth II"], sources: ["S-WINDSOR-1936-ACCESSION", "S-WINDSOR-1947-MARRIAGE"], summary: "Elizabeth Bowes-Lyon appears as George VI's consort and Queen Elizabeth II's mother.", confidence: "high" },
      { id: "queen-elizabeth-ii", name: "Queen Elizabeth II", type: "person", birth: "1926", death: "2022", places: ["London England", "Windsor England"], parents: ["George VI", "Elizabeth Bowes-Lyon"], spouses: ["Prince Philip"], children: ["Charles III", "Anne, Princess Royal"], sources: ["S-WINDSOR-1947-MARRIAGE", "S-WINDSOR-1948-BIRTH"], summary: "Queen Elizabeth II is the central bridge between the twentieth-century Windsor line and the current direct line.", confidence: "high" },
      { id: "prince-philip", name: "Prince Philip", type: "person", birth: "1921", death: "2021", places: ["London England", "Windsor England"], parents: [], spouses: ["Queen Elizabeth II"], children: ["Charles III", "Anne, Princess Royal"], sources: ["S-WINDSOR-1947-MARRIAGE", "S-WINDSOR-1948-BIRTH"], summary: "Prince Philip is represented as spouse of Queen Elizabeth II and father of Charles III and Anne.", confidence: "high" },
      { id: "charles-iii", name: "Charles III", type: "person", birth: "1948", death: "", places: ["London England"], parents: ["Queen Elizabeth II", "Prince Philip"], spouses: ["Diana, Princess of Wales"], children: ["William, Prince of Wales", "Prince Harry, Duke of Sussex"], sources: ["S-WINDSOR-1948-BIRTH", "S-WALES-1982-BIRTH"], summary: "Charles III is included as the current monarch and father of William and Harry.", confidence: "high" },
      { id: "diana-princess-of-wales", name: "Diana, Princess of Wales", type: "person", birth: "1961", death: "1997", places: ["London England"], parents: [], spouses: ["Charles III"], children: ["William, Prince of Wales", "Prince Harry, Duke of Sussex"], sources: ["S-WALES-1982-BIRTH"], summary: "Diana is represented as mother of William and Harry in the direct-line packet.", confidence: "high" },
      { id: "anne-princess-royal", name: "Anne, Princess Royal", type: "person", birth: "1950", death: "", places: ["London England"], parents: ["Queen Elizabeth II", "Prince Philip"], spouses: [], children: [], sources: ["S-WINDSOR-1948-BIRTH"], summary: "Anne appears as a collateral child of Elizabeth II and Philip, showing the vault can include siblings without expanding every branch.", confidence: "medium" },
      { id: "william-prince-of-wales", name: "William, Prince of Wales", type: "person", birth: "1982", death: "", places: ["London England"], parents: ["Charles III", "Diana, Princess of Wales"], spouses: ["Catherine, Princess of Wales"], children: ["Prince George of Wales", "Princess Charlotte of Wales", "Prince Louis of Wales"], sources: ["S-WALES-1982-BIRTH", "S-WALES-2011-MARRIAGE", "S-WALES-CHILDREN"], summary: "William is the direct-line bridge from Charles III to the Wales children.", confidence: "high" },
      { id: "catherine-princess-of-wales", name: "Catherine, Princess of Wales", type: "person", birth: "1982", death: "", places: ["London England"], parents: [], spouses: ["William, Prince of Wales"], children: ["Prince George of Wales", "Princess Charlotte of Wales", "Prince Louis of Wales"], sources: ["S-WALES-2011-MARRIAGE", "S-WALES-CHILDREN"], summary: "Catherine is represented as spouse of William and mother of George, Charlotte, and Louis.", confidence: "high" },
      { id: "prince-harry-duke-of-sussex", name: "Prince Harry, Duke of Sussex", type: "person", birth: "1984", death: "", places: ["London England"], parents: ["Charles III", "Diana, Princess of Wales"], spouses: [], children: [], sources: ["S-WALES-1982-BIRTH"], summary: "Harry is included as William's sibling and Charles III's younger son, with this packet leaving his branch for later expansion.", confidence: "medium" },
      { id: "prince-george-of-wales", name: "Prince George of Wales", type: "person", birth: "2013", death: "", places: ["London England"], parents: ["William, Prince of Wales", "Catherine, Princess of Wales"], spouses: [], children: [], sources: ["S-WALES-CHILDREN"], summary: "Prince George appears as the eldest child in the Wales family summary.", confidence: "high" },
      { id: "princess-charlotte-of-wales", name: "Princess Charlotte of Wales", type: "person", birth: "2015", death: "", places: ["London England"], parents: ["William, Prince of Wales", "Catherine, Princess of Wales"], spouses: [], children: [], sources: ["S-WALES-CHILDREN"], summary: "Princess Charlotte appears as the second child in the Wales family summary.", confidence: "high" },
      { id: "prince-louis-of-wales", name: "Prince Louis of Wales", type: "person", birth: "2018", death: "", places: ["London England"], parents: ["William, Prince of Wales", "Catherine, Princess of Wales"], spouses: [], children: [], sources: ["S-WALES-CHILDREN"], summary: "Prince Louis appears as the youngest child in the Wales family summary.", confidence: "high" }
    ],
    relationships: [
      ["George V", "George VI", "parent"], ["Queen Mary", "George VI", "parent"], ["George V", "Queen Mary", "spouse"],
      ["George VI", "Queen Elizabeth II", "parent"], ["Elizabeth Bowes-Lyon", "Queen Elizabeth II", "parent"], ["George VI", "Elizabeth Bowes-Lyon", "spouse"],
      ["Queen Elizabeth II", "Charles III", "parent"], ["Prince Philip", "Charles III", "parent"], ["Queen Elizabeth II", "Anne, Princess Royal", "parent"], ["Prince Philip", "Anne, Princess Royal", "parent"], ["Queen Elizabeth II", "Prince Philip", "spouse"],
      ["Charles III", "William, Prince of Wales", "parent"], ["Diana, Princess of Wales", "William, Prince of Wales", "parent"], ["Charles III", "Prince Harry, Duke of Sussex", "parent"], ["Diana, Princess of Wales", "Prince Harry, Duke of Sussex", "parent"], ["Charles III", "Diana, Princess of Wales", "spouse"],
      ["William, Prince of Wales", "Prince George of Wales", "parent"], ["Catherine, Princess of Wales", "Prince George of Wales", "parent"], ["William, Prince of Wales", "Princess Charlotte of Wales", "parent"], ["Catherine, Princess of Wales", "Princess Charlotte of Wales", "parent"], ["William, Prince of Wales", "Prince Louis of Wales", "parent"], ["Catherine, Princess of Wales", "Prince Louis of Wales", "parent"], ["William, Prince of Wales", "Catherine, Princess of Wales", "spouse"]
    ],
    places: [
      { name: "London England", summary: "Primary public-stage location for the royal household records in this packet.", sources: ["S-WINDSOR-1936-ACCESSION", "S-WINDSOR-1947-MARRIAGE", "S-WINDSOR-1948-BIRTH", "S-WALES-1982-BIRTH", "S-WALES-2011-MARRIAGE", "S-WALES-CHILDREN"] },
      { name: "Windsor England", summary: "Residence and dynastic place name associated with the House of Windsor.", sources: ["S-WINDSOR-1947-MARRIAGE", "S-WINDSOR-1948-BIRTH"] }
    ],
    events: [
      { name: "1947 Marriage of Elizabeth and Philip", date: "1947-11-20", people: ["Queen Elizabeth II", "Prince Philip", "George VI", "Elizabeth Bowes-Lyon"], sources: ["S-WINDSOR-1947-MARRIAGE"], summary: "The marriage notice links Elizabeth and Philip before the next generation appears." },
      { name: "1982 Birth of Prince William", date: "1982-06-21", people: ["William, Prince of Wales", "Charles III", "Diana, Princess of Wales"], sources: ["S-WALES-1982-BIRTH"], summary: "The birth bulletin establishes William as child of Charles and Diana." },
      { name: "2011 Marriage of William and Catherine", date: "2011-04-29", people: ["William, Prince of Wales", "Catherine, Princess of Wales"], sources: ["S-WALES-2011-MARRIAGE"], summary: "The marriage notice starts the Wales family branch." }
    ]
  },
  "fictional-mob-demo": {
    id: "fictional-mob-demo",
    label: "Fictional Mob Family",
    shortLabel: "Noir crime family",
    description: "A fully synthetic organized-crime family packet for testing aliases, uncertainty, and messy relationships.",
    privacy: "Synthetic fictional records. No real people, real families, or allegations.",
    defaultPerson: "Vittorio Romano",
    startPeople: ["Vittorio Romano", "Rosa Romano", "Marco Romano"],
    futureQuestions: [
      "Resolve whether Luca Bianchi is kin, crew, or both.",
      "Confirm the identity behind the initials M.R. in the warehouse ledger.",
      "Split social relationships from biological family relationships in graph filters."
    ],
    sourcePacket: {
      title: "Romano Family Fictional Noir Packet",
      privacy: "Synthetic fictional records. No real people, real families, or allegations.",
      sources: [
        { id: "S-ROMANO-1952-MARRIAGE", title: "City Hall Marriage Index: Romano and Bellini, 1952", type: "civil-record", text: "Vittorio Romano married Rosa Bellini in 1952. Witnesses included Rosa's brother Enzo Bellini and cousin Matteo Bellini." },
        { id: "S-ROMANO-1968-LEDGER", title: "Warehouse Ledger Fragment, 1968", type: "business-record", text: "Romano Imports payroll lists Vittorio, Rosa, sons Marco and Nico, and bookkeeper Lucia Romano. A side note references nephew Carlo Bellini." },
        { id: "S-ROMANO-1974-ARTICLE", title: "Harbor Gazette Article, 1974", type: "newspaper", text: "The Romano family gathered at St. Brigid's for the wedding of Marco Romano and Elena Greco. Younger brother Nico was named best man." },
        { id: "S-ROMANO-1981-COURT", title: "Fictional Court Exhibit: People v. Romano Imports, 1981", type: "court-record", text: "Exhibit identifies Vittorio Romano as company founder, Marco as operations manager, Nico as dock supervisor, and Lucia as accounts manager. Allegations are fictional and unresolved." },
        { id: "S-ROMANO-1992-OBIT", title: "Obituary: Rosa Bellini Romano, 1992", type: "obituary", text: "Rosa Bellini Romano was survived by sons Marco and Nico Romano, daughter Lucia Romano, brother Enzo Bellini, and grandchildren Sofia and Dante Romano." }
      ]
    },
    people: [
      { id: "vittorio-romano", name: "Vittorio Romano", type: "person", birth: "1928", death: "1985", places: ["Port Mercer", "St Brigid Parish"], parents: [], spouses: ["Rosa Romano"], children: ["Marco Romano", "Nico Romano", "Lucia Romano"], sources: ["S-ROMANO-1952-MARRIAGE", "S-ROMANO-1968-LEDGER", "S-ROMANO-1981-COURT"], summary: "Vittorio is the fictional founder of Romano Imports and patriarch of the Romano branch.", confidence: "high" },
      { id: "rosa-romano", name: "Rosa Romano", type: "person", birth: "1930", death: "1992", places: ["Port Mercer", "St Brigid Parish"], parents: [], spouses: ["Vittorio Romano"], children: ["Marco Romano", "Nico Romano", "Lucia Romano"], siblings: ["Enzo Bellini"], sources: ["S-ROMANO-1952-MARRIAGE", "S-ROMANO-1992-OBIT"], summary: "Rosa Bellini Romano connects the Romano and Bellini branches.", confidence: "high" },
      { id: "enzo-bellini", name: "Enzo Bellini", type: "person", birth: "1934", death: "", places: ["Port Mercer"], parents: [], spouses: [], children: ["Carlo Bellini"], siblings: ["Rosa Romano"], sources: ["S-ROMANO-1952-MARRIAGE", "S-ROMANO-1992-OBIT"], summary: "Enzo is Rosa's brother and Carlo Bellini's likely father in the fictional packet.", confidence: "medium" },
      { id: "marco-romano", name: "Marco Romano", type: "person", birth: "1954", death: "", places: ["Port Mercer", "St Brigid Parish"], parents: ["Vittorio Romano", "Rosa Romano"], spouses: ["Elena Romano"], children: ["Sofia Romano", "Dante Romano"], sources: ["S-ROMANO-1968-LEDGER", "S-ROMANO-1974-ARTICLE", "S-ROMANO-1981-COURT", "S-ROMANO-1992-OBIT"], summary: "Marco is the elder Romano son, named in family, business, and fictional court sources.", confidence: "high" },
      { id: "elena-romano", name: "Elena Romano", type: "person", birth: "1956", death: "", places: ["St Brigid Parish"], parents: [], spouses: ["Marco Romano"], children: ["Sofia Romano", "Dante Romano"], sources: ["S-ROMANO-1974-ARTICLE"], summary: "Elena Greco Romano is supported by the wedding article and needs more independent records.", confidence: "low" },
      { id: "nico-romano", name: "Nico Romano", type: "person", birth: "1958", death: "", places: ["Port Mercer"], parents: ["Vittorio Romano", "Rosa Romano"], spouses: [], children: [], sources: ["S-ROMANO-1968-LEDGER", "S-ROMANO-1974-ARTICLE", "S-ROMANO-1981-COURT", "S-ROMANO-1992-OBIT"], summary: "Nico is Marco's younger brother and appears in both family and business records.", confidence: "high" },
      { id: "lucia-romano", name: "Lucia Romano", type: "person", birth: "1961", death: "", places: ["Port Mercer"], parents: ["Vittorio Romano", "Rosa Romano"], spouses: [], children: [], sources: ["S-ROMANO-1968-LEDGER", "S-ROMANO-1981-COURT", "S-ROMANO-1992-OBIT"], summary: "Lucia appears as daughter of Vittorio and Rosa and as accounts manager in the fictional exhibit.", confidence: "high" },
      { id: "carlo-bellini", name: "Carlo Bellini", type: "person", birth: "1959", death: "", places: ["Port Mercer"], parents: ["Enzo Bellini"], spouses: [], children: [], sources: ["S-ROMANO-1968-LEDGER"], summary: "Carlo is named as a nephew in one ledger note; the packet marks his parentage as provisional.", confidence: "low" },
      { id: "sofia-romano", name: "Sofia Romano", type: "person", birth: "1976", death: "", places: ["Port Mercer"], parents: ["Marco Romano", "Elena Romano"], spouses: [], children: [], sources: ["S-ROMANO-1992-OBIT"], summary: "Sofia is listed as Rosa's granddaughter in the obituary.", confidence: "medium" },
      { id: "dante-romano", name: "Dante Romano", type: "person", birth: "1979", death: "", places: ["Port Mercer"], parents: ["Marco Romano", "Elena Romano"], spouses: [], children: [], sources: ["S-ROMANO-1992-OBIT"], summary: "Dante is listed as Rosa's grandson in the obituary.", confidence: "medium" },
      { id: "luca-bianchi", name: "Luca Bianchi", type: "person", birth: "", death: "", places: ["Port Mercer"], parents: [], spouses: [], children: [], sources: ["S-ROMANO-1981-COURT"], summary: "Luca appears only in a fictional court exhibit as an associate, so he remains a non-family research lead.", confidence: "low" }
    ],
    relationships: [
      ["Vittorio Romano", "Rosa Romano", "spouse"], ["Vittorio Romano", "Marco Romano", "parent"], ["Rosa Romano", "Marco Romano", "parent"], ["Vittorio Romano", "Nico Romano", "parent"], ["Rosa Romano", "Nico Romano", "parent"], ["Vittorio Romano", "Lucia Romano", "parent"], ["Rosa Romano", "Lucia Romano", "parent"],
      ["Enzo Bellini", "Carlo Bellini", "parent"], ["Marco Romano", "Elena Romano", "spouse"], ["Marco Romano", "Sofia Romano", "parent"], ["Elena Romano", "Sofia Romano", "parent"], ["Marco Romano", "Dante Romano", "parent"], ["Elena Romano", "Dante Romano", "parent"], ["Rosa Romano", "Enzo Bellini", "sibling"], ["Marco Romano", "Nico Romano", "sibling"], ["Marco Romano", "Lucia Romano", "sibling"]
    ],
    places: [
      { name: "Port Mercer", summary: "Fictional harbor city used as the business and family setting.", sources: ["S-ROMANO-1968-LEDGER", "S-ROMANO-1981-COURT", "S-ROMANO-1992-OBIT"] },
      { name: "St Brigid Parish", summary: "Fictional parish where the family marriage and wedding notices cluster.", sources: ["S-ROMANO-1952-MARRIAGE", "S-ROMANO-1974-ARTICLE"] }
    ],
    events: [
      { name: "1952 Marriage of Vittorio Romano and Rosa Bellini", date: "1952", people: ["Vittorio Romano", "Rosa Romano", "Enzo Bellini"], sources: ["S-ROMANO-1952-MARRIAGE"], summary: "The marriage index creates the Romano-Bellini connection." },
      { name: "1974 Wedding of Marco Romano and Elena Greco", date: "1974", people: ["Marco Romano", "Elena Romano", "Nico Romano"], sources: ["S-ROMANO-1974-ARTICLE"], summary: "The wedding article supports Marco and Elena's marriage and Nico's sibling role." },
      { name: "1992 Death of Rosa Romano", date: "1992", people: ["Rosa Romano", "Marco Romano", "Nico Romano", "Lucia Romano", "Enzo Bellini", "Sofia Romano", "Dante Romano"], sources: ["S-ROMANO-1992-OBIT"], summary: "The obituary ties together descendants and the Bellini sibling link." }
    ]
  }
};

function getDemoFamily(packetId) {
  return demoFamilies[packetId] || demoFamilies["whitfield-hart-demo"];
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, null, 2));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function link(name, folder = "People") {
  return `[[${folder}/${name}|${name}]]`;
}

function sourceLink(sourceId, family) {
  const source = family.sourcePacket.sources.find((item) => item.id === sourceId);
  return source ? `[[Sources/${sourceFileName(source)}|${source.title}]]` : sourceId;
}

function safeNoteName(name) {
  return name.replace(/[<>:"/\\|?*]/g, " -").replace(/\s+/g, " ").trim();
}

function sourceFileName(source) {
  return safeNoteName(source.title);
}

function yamlList(items) {
  if (!items?.length) return "[]";
  return `\n${items.map((item) => `  - "${item.replaceAll('"', '\\"')}"`).join("\n")}`;
}

function personMarkdown(person, family) {
  const relationshipLines = [
    ...person.parents.map((name) => `- Parent: ${link(name)}`),
    ...person.spouses.map((name) => `- Spouse: ${link(name)}`),
    ...person.children.map((name) => `- Child: ${link(name)}`),
    ...(person.siblings || []).map((name) => `- Sibling: ${link(name)}`),
    ...family.relationships
      .filter(([from, to, kind]) => kind === "sibling" && (from === person.name || to === person.name))
      .map(([from, to]) => `- Sibling: ${link(from === person.name ? to : from)}`)
  ];
  const researchQuestions = person.confidence === "low"
    ? "\n## Needs Review\n\n- This person is supported by a single source. Look for a birth, death, census, or probate record before treating the relationship as confirmed.\n"
    : "";

  return `---\ntype: person\nname: "${person.name}"\nbirth: "${person.birth}"\ndeath: "${person.death}"\nconfidence: "${person.confidence}"\nparents:${yamlList(person.parents)}\nspouses:${yamlList(person.spouses)}\nchildren:${yamlList(person.children)}\nsources:${yamlList(person.sources)}\n---\n\n# ${person.name}\n\n${person.summary}\n\n## Relationships\n\n${relationshipLines.length ? relationshipLines.join("\n") : "- No direct relationships confirmed in the demo packet."}\n\n## Places\n\n${person.places.length ? person.places.map((place) => `- [[Places/${place}|${place}]]`).join("\n") : "- No place confirmed yet."}\n\n## Evidence\n\n${person.sources.map((source) => `- ${sourceLink(source, family)}`).join("\n")}${researchQuestions}`;
}

function sourceMarkdown(source, family) {
  return `---\ntype: source\nsource_id: "${source.id}"\nsource_type: "${source.type}"\n---\n\n# ${source.title}\n\n${source.text}\n\n## Extracted Leads\n\n${family.people.filter((person) => person.sources.includes(source.id)).map((person) => `- ${link(person.name)}`).join("\n")}\n`;
}

function placeMarkdown(place, family) {
  const linkedPeople = family.people.filter((person) => person.places.includes(place.name));
  return `---\ntype: place\nname: "${place.name}"\nsources:${yamlList(place.sources)}\n---\n\n# ${place.name}\n\n${place.summary}\n\n## People\n\n${linkedPeople.map((person) => `- ${link(person.name)}`).join("\n")}\n\n## Evidence\n\n${place.sources.map((source) => `- ${sourceLink(source, family)}`).join("\n")}\n`;
}

function eventMarkdown(event, family) {
  return `---\ntype: event\ndate: "${event.date}"\npeople:${yamlList(event.people)}\nsources:${yamlList(event.sources)}\n---\n\n# ${event.name}\n\n${event.summary}\n\n## People\n\n${event.people.map((person) => `- ${link(person)}`).join("\n")}\n\n## Evidence\n\n${event.sources.map((source) => `- ${sourceLink(source, family)}`).join("\n")}\n`;
}

function mermaidTree(family) {
  const nodeId = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const lines = ["```mermaid", "flowchart TD"];
  for (const person of family.people) {
    lines.push(`  ${nodeId(person.name)}["${person.name}"]`);
  }
  for (const [from, to, kind] of family.relationships) {
    const arrow = kind === "spouse" ? "---" : kind === "sibling" ? "-. sibling .-" : "-- parent -->";
    lines.push(`  ${nodeId(from)} ${arrow} ${nodeId(to)}`);
  }
  lines.push("```");
  return lines.join("\n");
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&apos;"
  }[char]));
}

function treeSvg(family) {
  const parentEdges = family.relationships.filter(([, , kind]) => kind === "parent");
  const depthByName = new Map(family.people.map((person) => [person.name, 0]));
  for (let pass = 0; pass < family.people.length; pass += 1) {
    let changed = false;
    for (const [from, to] of parentEdges) {
      const nextDepth = (depthByName.get(from) || 0) + 1;
      if (nextDepth > (depthByName.get(to) || 0)) {
        depthByName.set(to, nextDepth);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const rows = new Map();
  for (const person of family.people) {
    const row = depthByName.get(person.name) || 0;
    rows.set(row, [...(rows.get(row) || []), person]);
  }

  const nodeWidth = 172;
  const nodeHeight = 50;
  const xGap = 34;
  const yGap = 82;
  const padding = 28;
  const maxColumns = Math.max(...[...rows.values()].map((row) => row.length));
  const width = Math.max(980, padding * 2 + maxColumns * nodeWidth + (maxColumns - 1) * xGap);
  const height = padding * 2 + rows.size * nodeHeight + (rows.size - 1) * yGap;
  const nodes = [];

  for (const [rowIndex, row] of [...rows.entries()].sort(([a], [b]) => a - b)) {
    const rowWidth = row.length * nodeWidth + (row.length - 1) * xGap;
    const startX = (width - rowWidth) / 2;
    row.forEach((person, index) => {
      nodes.push([person.name, startX + index * (nodeWidth + xGap), padding + rowIndex * (nodeHeight + yGap)]);
    });
  }

  const byName = Object.fromEntries(nodes.map(([name, x, y]) => [name, { x, y }]));
  const edgeLines = family.relationships.map(([from, to, kind]) => {
    const a = byName[from];
    const b = byName[to];
    if (!a || !b) return "";
    return `<line x1="${a.x + nodeWidth / 2}" y1="${a.y + nodeHeight / 2}" x2="${b.x + nodeWidth / 2}" y2="${b.y + nodeHeight / 2}" class="${kind}" />`;
  }).join("\n");
  const nodeLines = nodes.map(([name, x, y]) => {
    const person = family.people.find((item) => item.name === name);
    return `<g><rect x="${x}" y="${y}" width="${nodeWidth}" height="${nodeHeight}" rx="8" class="node ${person?.confidence || "medium"}" /><text x="${x + nodeWidth / 2}" y="${y + 30}" text-anchor="middle">${escapeXml(name)}</text></g>`;
  }).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Family tree for the ${escapeXml(family.label)} demo packet">
  <style>
    .parent{stroke:#2f6f5e;stroke-width:2}.spouse{stroke:#946b2d;stroke-width:2;stroke-dasharray:6 5}.sibling{stroke:#245f91;stroke-width:2;stroke-dasharray:2 5}
    .node{fill:#fff;stroke:#c8d0d7;stroke-width:1.5}.high{stroke:#2f6f5e}.medium{stroke:#946b2d}.low{stroke:#b75248}
    text{font:600 12px system-ui, sans-serif;fill:#162129}
  </style>
  ${edgeLines}
  ${nodeLines}
</svg>`;
}

async function writeRunFile(runDir, relativePath, content) {
  const filePath = join(runDir, relativePath);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, content, "utf8");
}

async function createFamilyVaultRun(options = {}) {
  const family = getDemoFamily(options.packet);
  const { sourcePacket, people, relationships, places, events } = family;
  const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
  const runDir = join(RUN_ROOT, runId);
  const vaultRoot = "output/family-ties-vault";
  const log = [
    "Created fresh sandbox workspace",
    `Materialized manifest with ${family.label} input packet`,
    "Mounted source packet under input/source-packet.json",
    "Wrote task contract under instructions/task.md",
    "Extracted people, sources, places, events, and relationships",
    "Generated Obsidian-compatible Markdown vault",
    "Rendered Mermaid tree and standalone SVG preview",
    "Flagged low-confidence people as Needs Review"
  ];

  const manifest = {
    runId,
    mode: "local-sandbox-demo",
    packet: family.id,
    packetLabel: family.label,
    note: "This dependency-light demo mirrors the Agents SDK sandbox contract: fresh workspace, relative paths, scoped input, output inspection, no secrets.",
    entries: {
      "input/source-packet.json": "Synthetic family-history source packet",
      "instructions/task.md": "Agent task contract",
      "output/family-ties-vault/": "Generated Obsidian vault",
      "output/tree/family-tree.svg": "Visual preview artifact"
    },
    bestPractices: [
      "All manifest paths are workspace-relative.",
      "Input packet is synthetic and demo-safe.",
      "No credentials are placed in prompts, task files, or generated artifacts.",
      "Ambiguous relationships are marked for review.",
      "Generated artifacts remain inspectable before export."
    ]
  };

  const task = `# Family Ties task\n\nBuild an Obsidian-compatible family-history vault from input/source-packet.json.\n\nRules:\n\n- Use only demo-safe source data in the workspace.\n- Write one Markdown note per person, source, place, and event.\n- Use YAML frontmatter and Obsidian wikilinks.\n- Preserve citations back to Sources notes.\n- Mark low-confidence relationships as Needs Review.\n- Export graph.json and a visual family tree.\n`;

  await mkdir(runDir, { recursive: true });
  await writeRunFile(runDir, "manifest.json", JSON.stringify(manifest, null, 2));
  await writeRunFile(runDir, "input/source-packet.json", JSON.stringify(sourcePacket, null, 2));
  await writeRunFile(runDir, "instructions/task.md", task);

  const reviewQueue = people.filter((person) => person.confidence === "low").map((person) => person.name);
  const futureQuestions = family.futureQuestions;
  await writeRunFile(runDir, `${vaultRoot}/index.md`, `---\ntype: index\nproject: "Family Ties"\npacket: "${family.label}"\n---\n\n# Family Ties Vault: ${family.label}\n\nThis Obsidian-compatible vault was generated from a demo-safe source packet inside a sandbox-style workspace.\n\n## Start Here\n\n${family.startPeople.map((name) => `- [[People/${name}|${name}]]`).join("\n")}\n- [[family-tree|Family Tree]]\n- [[research-log|Research Log]]\n\n## Review Queue\n\n${reviewQueue.length ? reviewQueue.map((name) => `- [[People/${name}|${name}]] needs more evidence.`).join("\n") : "- No low-confidence people in this packet."}\n`);
  await writeRunFile(runDir, `${vaultRoot}/family-tree.md`, `# Family Tree\n\n${mermaidTree(family)}\n\n## Legend\n\n- Solid labeled edges indicate parent relationships.\n- Dashed gold edges indicate spouse relationships.\n- Dotted blue edges indicate sibling relationships.\n- Low-confidence people remain linked but marked in their pages.\n`);
  await writeRunFile(runDir, `${vaultRoot}/research-log.md`, `# Research Log\n\n${log.map((line) => `- ${line}`).join("\n")}\n\n## Future Questions\n\n${futureQuestions.map((question) => `- ${question}`).join("\n")}\n`);

  for (const person of people) {
    await writeRunFile(runDir, `${vaultRoot}/People/${person.name}.md`, personMarkdown(person, family));
  }
  for (const source of sourcePacket.sources) {
    await writeRunFile(runDir, `${vaultRoot}/Sources/${sourceFileName(source)}.md`, sourceMarkdown(source, family));
  }
  for (const place of places) {
    await writeRunFile(runDir, `${vaultRoot}/Places/${place.name}.md`, placeMarkdown(place, family));
  }
  for (const event of events) {
    await writeRunFile(runDir, `${vaultRoot}/Events/${event.name}.md`, eventMarkdown(event, family));
  }

  const graph = {
    nodes: people.map((person) => ({
      id: person.id,
      label: person.name,
      type: "person",
      confidence: person.confidence
    })),
    edges: relationships.map(([from, to, kind]) => ({ from, to, kind })),
    sources: sourcePacket.sources.map(({ id, title, type }) => ({ id, title, type }))
  };
  await writeRunFile(runDir, `${vaultRoot}/graph.json`, JSON.stringify(graph, null, 2));
  await writeRunFile(runDir, "output/tree/family-tree.svg", treeSvg(family));
  await writeRunFile(runDir, "audit-log.json", JSON.stringify(log.map((message, index) => ({
    step: index + 1,
    message,
    timestamp: new Date(Date.now() + index * 750).toISOString()
  })), null, 2));

  return {
    runId,
    runDir,
    packet: {
      id: family.id,
      label: family.label,
      defaultPerson: family.defaultPerson
    },
    manifest,
    graph,
    log,
    files: [
      "manifest.json",
      "input/source-packet.json",
      "instructions/task.md",
      `${vaultRoot}/index.md`,
      `${vaultRoot}/family-tree.md`,
      `${vaultRoot}/research-log.md`,
      `${vaultRoot}/graph.json`,
      "output/tree/family-tree.svg",
      "audit-log.json",
      ...people.map((person) => `${vaultRoot}/People/${person.name}.md`),
      ...sourcePacket.sources.map((source) => `${vaultRoot}/Sources/${sourceFileName(source)}.md`)
    ],
    reviewQueue,
    stats: {
      people: people.length,
      sources: sourcePacket.sources.length,
      relationships: relationships.length,
      vaultFiles: 3 + people.length + sourcePacket.sources.length + places.length + events.length + 1
    },
    options
  };
}

function safeRunPath(runId, relativePath) {
  const normalized = normalize(relativePath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(RUN_ROOT, runId, normalized);
  if (!filePath.startsWith(join(RUN_ROOT, runId))) return null;
  return filePath;
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const normalized = normalize(decodeURIComponent(requested)).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(ROOT, normalized);

  try {
    const content = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(content);
  } catch {
    json(res, 404, { error: "Not found" });
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === "GET" && url.pathname === "/api/status") {
      json(res, 200, {
        app: "Family Ties",
        mode: "local-sandbox-demo",
        hasApiKey: Boolean(process.env.OPENAI_API_KEY),
        bestPracticeSource: "https://developers.openai.com/api/docs/guides/agents/sandboxes"
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/demo-families") {
      json(res, 200, Object.values(demoFamilies).map((family) => ({
        id: family.id,
        label: family.label,
        shortLabel: family.shortLabel,
        description: family.description,
        privacy: family.privacy,
        people: family.people.length,
        sources: family.sourcePacket.sources.length,
        relationships: family.relationships.length
      })));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/source-packet") {
      json(res, 200, getDemoFamily(url.searchParams.get("packet")).sourcePacket);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/runs") {
      const body = await readJson(req);
      const result = await createFamilyVaultRun(body);
      json(res, 200, result);
      return;
    }

    const runFileMatch = url.pathname.match(/^\/api\/runs\/([^/]+)\/file$/);
    if (req.method === "GET" && runFileMatch) {
      const filePath = safeRunPath(runFileMatch[1], url.searchParams.get("path") || "");
      if (!filePath || !existsSync(filePath)) {
        json(res, 404, { error: "Run file not found" });
        return;
      }
      const content = await readFile(filePath);
      res.writeHead(200, {
        "Content-Type": mimeTypes[extname(filePath)] || "text/plain; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end(content);
      return;
    }

    if (req.method === "GET") {
      await serveStatic(req, res);
      return;
    }

    json(res, 405, { error: "Method not allowed" });
  } catch (error) {
    json(res, 500, { error: error instanceof Error ? error.message : "Unknown error" });
  }
});

server.listen(PORT, () => {
  console.log(`Family Ties running at http://localhost:${PORT}`);
});
