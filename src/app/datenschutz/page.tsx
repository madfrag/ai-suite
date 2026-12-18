import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Datenschutz — AI Suite',
};

export default function DatenschutzPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="bg-background text-foreground flex-1 py-16 px-4 md:px-8 outline-none"
    >
      <div className="max-w-3xl mx-auto space-y-12">
        <div lang="de" className="space-y-12">
          <div className="space-y-4">
            <h1 className="text-4xl font-bold uppercase tracking-tight text-foreground">
              Datenschutzerklärung
            </h1>
            <p className="text-muted-foreground leading-relaxed max-w-prose">
              Diese Erklärung informiert Sie darüber, welche personenbezogenen Daten bei der Nutzung
              von AI Suite verarbeitet werden.
            </p>
            <p className="text-sm">
              <a href="#english" lang="en" className="underline text-foreground">
                English version below ↓
              </a>
            </p>
          </div>

          <section className="space-y-2">
            <h2 className="text-xl font-bold uppercase tracking-wide">1. Verantwortlicher</h2>
            <p className="text-muted-foreground leading-relaxed">
              Rushan Engalychev
              <br />
              c/o Block Services
              <br />
              Stuttgarter Str. 106
              <br />
              70736 Fellbach
              <br />
              Deutschland
              <br />
              E-Mail:{' '}
              <a href="mailto:rushan@engalychev.com" className="underline text-foreground">
                rushan@engalychev.com
              </a>
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h2 className="text-xl font-bold uppercase tracking-wide">2. Allgemeines</h2>
            <p className="text-muted-foreground leading-relaxed">
              AI Suite ist ein privates Demo-/Portfolio-Projekt zur Veranschaulichung technischer
              Fähigkeiten. Es werden keine Daten zu Werbezwecken ausgewertet, keine
              Analyse-/Tracking-Tools eingesetzt und keine Daten verkauft.
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h2 className="text-xl font-bold uppercase tracking-wide">3. Hosting (Vercel)</h2>
            <p className="text-muted-foreground leading-relaxed">
              Diese Anwendung wird über Vercel Inc. gehostet (Vercel Inc., 340 S Lemon Ave #4133,
              Walnut, CA 91789, USA). Beim Aufruf der Seite verarbeitet Vercel automatisch
              technische Zugriffsdaten (u. a. IP-Adresse, Datum/Uhrzeit des Zugriffs, aufgerufene
              Seite, Browsertyp) in Server-Logfiles, um den Betrieb der Seite technisch
              sicherzustellen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes
              Interesse an einem sicheren und funktionsfähigen Betrieb). Die serverseitigen
              Funktionen der Anwendung (API-Routen) werden in der EU-Region Dublin ausgeführt;
              dennoch kann es – etwa durch die Verarbeitung von Logdaten durch Vercel selbst – zu
              einer Datenübermittlung in die USA (Drittland) kommen; nach Angaben von Vercel stützt
              sich das Unternehmen hierfür auf geeignete Garantien (u. a.
              EU-Standardvertragsklauseln).
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h2 className="text-xl font-bold uppercase tracking-wide">
              4. Verarbeitete Daten in dieser Anwendung
            </h2>

            <div className="space-y-4 pt-2">
              <div>
                <h3 className="font-semibold text-foreground">a) Ratenbegrenzung (IP-Adresse)</h3>
                <p className="text-muted-foreground leading-relaxed">
                  Um Missbrauch der KI-Funktionen zu verhindern und Kosten zu begrenzen, wird bei
                  jedem Aufruf der Chat-, Zusammenfassungs- und Bildbeschreibungs-Endpunkte ein
                  Zähler gespeichert: Ihre IP-Adresse, der aufgerufene Endpunkt und das Datum. Der
                  Zähler liegt in einer Supabase-Datenbank mit Serverstandort EU (Irland), wird nur
                  für den laufenden Tag benötigt und spätestens beim ersten Aufruf am Folgetag
                  gelöscht; er wird nicht mit einem Nutzerkonto verknüpft. Inhalte (Ihre
                  Nachrichten, Texte oder Bilder) werden dort nicht gespeichert. Ist die Datenbank
                  nicht erreichbar, sind die kostenpflichtigen Funktionen vorübergehend
                  abgeschaltet. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse
                  am Schutz vor Missbrauch und an kalkulierbaren Betriebskosten).
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">b) Theme-Cookie</h3>
                <p className="text-muted-foreground leading-relaxed">
                  Ein technisch notwendiges Cookie speichert die von Ihnen gewählte Darstellung
                  (hell/dunkel). Es enthält keine personenbezogenen Daten und dient ausschließlich
                  der Funktionalität der Seite. Rechtsgrundlage: § 25 Abs. 2 Nr. 2 TDDDG bzw. Art. 6
                  Abs. 1 lit. f DSGVO — eine Einwilligung ist hierfür nicht erforderlich.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">
                  c) Chat-Nachrichten, Textzusammenfassungen und Bildbeschreibungen
                </h3>
                <p className="text-muted-foreground leading-relaxed">
                  Wenn Sie den Chatbot, den Text-Summarizer oder die Bildbeschreibung auf dem Server
                  nutzen, wird der von Ihnen eingegebene Text bzw. das von Ihnen gewählte Bild zur
                  Erzeugung der Antwort, Zusammenfassung oder Bildbeschreibung an einen der
                  folgenden KI-Anbieter übermittelt:
                </p>
                <ul className="list-disc pl-6 text-muted-foreground leading-relaxed space-y-1 mt-2">
                  <li>
                    <span className="text-foreground">OpenAI</span> (OpenAI Ireland Ltd. / OpenAI,
                    L.L.C., USA) — für Chat-Antworten und, wenn Sie es auswählen, für
                    Zusammenfassungen und Bildbeschreibungen
                  </li>
                  <li>
                    <span className="text-foreground">Hugging Face</span> (Hugging Face, Inc., USA)
                    — wenn Sie es auswählen, für Zusammenfassungen
                  </li>
                  <li>
                    <span className="text-foreground">Groq</span> (Groq, Inc., USA) — wenn Sie es
                    auswählen, für Bildbeschreibungen. Nach Angaben von Groq werden Anfragen
                    standardmäßig nicht gespeichert (abgesehen von Protokollen zur
                    Missbrauchserkennung für bis zu 30 Tage) und nicht zum Training von Modellen
                    verwendet.
                  </li>
                </ul>
                <p className="text-muted-foreground leading-relaxed mt-2">
                  Bilder werden vor dem Hochladen in Ihrem Browser auf höchstens 1024 Pixel
                  verkleinert. Diese Website verarbeitet sie nur im Arbeitsspeicher, um sie an den
                  Anbieter weiterzugeben, und speichert sie nicht.
                </p>
                <p className="text-muted-foreground leading-relaxed mt-2">
                  Die Übermittlung an diese Anbieter kann eine Verarbeitung außerhalb der EU
                  (insbesondere USA) beinhalten. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO
                  (Erbringung der von Ihnen angefragten Funktion). Bitte geben Sie keine sensiblen
                  oder identifizierenden Daten in den Chat oder die Zusammenfassungs-Eingabe ein und
                  laden Sie keine Bilder hoch, auf denen Personen erkennbar sind.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">d) Speicherung in Ihrem Browser</h3>
                <p className="text-muted-foreground leading-relaxed">
                  Chatnachrichten, KI-generierte Sitzungszusammenfassungen sowie von Ihnen
                  gespeicherte Text-Zusammenfassungen werden ausschließlich im Speicher Ihres
                  Browsers (IndexedDB) auf Ihrem Gerät abgelegt. Die Server dieser Website speichern
                  sie nicht. Für jede Antwort sendet Ihr Browser den bisherigen Gesprächsverlauf
                  bzw. dessen Zusammenfassung mit; der Server verarbeitet ihn nur zur Erzeugung der
                  Antwort und behält ihn nicht. Sie löschen diese Daten, indem Sie die Website-Daten
                  Ihres Browsers löschen. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO sowie § 25
                  Abs. 2 Nr. 2 TDDDG (für die von Ihnen angefragte Funktion unbedingt erforderliche
                  Speicherung auf Ihrem Gerät).
                </p>
                <p className="text-muted-foreground leading-relaxed mt-2">
                  Im „Privatmodus“ des Chatbots wird der Gesprächsverlauf auch in Ihrem Browser
                  nicht gespeichert; er verbleibt nur im Arbeitsspeicher der Seite und geht beim
                  Neuladen oder Verlassen der Seite verloren. Der Text wird weiterhin zur
                  Beantwortung an den KI-Anbieter übermittelt (siehe Punkt c); die IP-basierte
                  Ratenbegrenzung (siehe Punkt a) gilt auch im Privatmodus.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">e) Bildvorschau (Lorem Picsum)</h3>
                <p className="text-muted-foreground leading-relaxed">
                  Auf der About-Seite lädt Ihr Browser direkt Vorschaubilder vom Drittanbieter Lorem
                  Picsum (picsum.photos). Dabei kann Ihre IP-Adresse an diesen Anbieter übermittelt
                  werden. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an
                  einer funktionsfähigen Darstellung der Seite).
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">f) Hinweis- und Zustimmungsdialog</h3>
                <p className="text-muted-foreground leading-relaxed">
                  Vor der ersten Nutzung des Chatbots, des Text-Summarizers oder der
                  Bildbeschreibung werden Sie über die Verarbeitung (Übermittlung an KI-Anbieter,
                  Speicherung in Ihrem Browser) informiert und um Ihre Zustimmung gebeten. Ihre
                  Entscheidung wird mit Versionsnummer und Zeitpunkt im lokalen Speicher
                  (localStorage) Ihres Browsers abgelegt, nicht auf dem Server. Lehnen Sie ab,
                  werden Sie zur Startseite geleitet und es wird nichts gespeichert. Sie können die
                  Zustimmung jederzeit widerrufen, indem Sie die Website-Daten Ihres Browsers
                  löschen; bei einer Änderung dieser Erklärung wird die Zustimmung erneut abgefragt.
                  Rechtsgrundlage: Art. 6 Abs. 1 lit. a DSGVO sowie, für die Übermittlung in
                  Drittländer, Art. 49 Abs. 1 lit. a DSGVO.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-foreground">
                  g) Bildbeschreibung im Browser (lokales Modell)
                </h3>
                <p className="text-muted-foreground leading-relaxed">
                  Die Bildbeschreibung bietet zusätzlich ein Modell an, das vollständig in Ihrem
                  Browser läuft; das Bild verlässt dabei Ihr Gerät nicht. Erst wenn Sie auf „Modell
                  herunterladen“ klicken, lädt Ihr Browser die Modelldateien (etwa 246 MB) von
                  Hugging Face (huggingface.co, Hugging Face, Inc., USA) und die dafür nötige
                  Laufzeitbibliothek vom Content-Delivery-Netzwerk jsDelivr (cdn.jsdelivr.net).
                  Dabei werden Ihre IP-Adresse und übliche Verbindungsdaten an diese Anbieter
                  übermittelt. Die Dateien werden im Speicher Ihres Browsers zwischengespeichert,
                  bis Sie die Website-Daten löschen. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO
                  (Erbringung der von Ihnen angefragten Funktion).
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h2 className="text-xl font-bold uppercase tracking-wide">5. Speicherdauer</h2>
            <p className="text-muted-foreground leading-relaxed">
              Die Ratenbegrenzungs-Daten (IP-Adresse) werden nur für den laufenden Tag gespeichert
              und spätestens beim ersten Aufruf am Folgetag gelöscht. Chatnachrichten,
              Sitzungszusammenfassungen und gespeicherte Text-Zusammenfassungen liegen nur in Ihrem
              Browser, bis Sie sie dort löschen (Website-Daten löschen); von den gespeicherten
              Text-Zusammenfassungen behält der Browser höchstens die 50 neuesten.
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h2 className="text-xl font-bold uppercase tracking-wide">6. Ihre Rechte</h2>
            <p className="text-muted-foreground leading-relaxed">
              Sie haben nach der DSGVO insbesondere folgende Rechte: Auskunft (Art. 15),
              Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18),
              Datenübertragbarkeit (Art. 20) sowie Widerspruch (Art. 21) gegen die Verarbeitung.
              Ihre Chats und gespeicherten Zusammenfassungen liegen nur in Ihrem Browser und lassen
              sich dort jederzeit löschen. Für alle anderen Anliegen, etwa zu den Daten der
              Ratenbegrenzung, wenden Sie sich bitte per E-Mail an{' '}
              <a href="mailto:rushan@engalychev.com" className="underline text-foreground">
                rushan@engalychev.com
              </a>{' '}
              — nennen Sie nach Möglichkeit den ungefähren Zeitpunkt Ihres Besuchs, damit ich Ihre
              Daten zuordnen kann.
            </p>
            <p className="text-muted-foreground leading-relaxed">
              Außerdem haben Sie das Recht, sich bei einer Datenschutzaufsichtsbehörde zu
              beschweren, z. B. beim Landesbeauftragten für den Datenschutz und die
              Informationsfreiheit Baden-Württemberg.
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h2 className="text-xl font-bold uppercase tracking-wide">
              7. Keine automatisierte Entscheidungsfindung
            </h2>
            <p className="text-muted-foreground leading-relaxed">
              Es findet keine automatisierte Entscheidungsfindung im Sinne des Art. 22 DSGVO statt,
              die rechtliche oder ähnlich erhebliche Auswirkungen auf Sie hätte.
            </p>
          </section>
        </div>

        <div
          lang="en"
          id="english"
          className="scroll-mt-16 space-y-12 border-t-2 border-border pt-12"
        >
          <div className="space-y-4">
            <h2 className="text-4xl font-bold uppercase tracking-tight text-foreground">
              Privacy Policy
            </h2>
            <p className="text-muted-foreground leading-relaxed max-w-prose">
              This policy explains which personal data is processed when you use AI Suite.
            </p>
            <p className="text-sm italic text-muted-foreground leading-relaxed max-w-prose">
              This English text is a convenience translation. In case of any discrepancy, the German
              version prevails.
            </p>
          </div>

          <section className="space-y-2">
            <h3 className="text-xl font-bold uppercase tracking-wide">1. Controller</h3>
            <p className="text-muted-foreground leading-relaxed">
              Rushan Engalychev
              <br />
              c/o Block Services
              <br />
              Stuttgarter Str. 106
              <br />
              70736 Fellbach
              <br />
              Germany
              <br />
              Email:{' '}
              <a href="mailto:rushan@engalychev.com" className="underline text-foreground">
                rushan@engalychev.com
              </a>
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h3 className="text-xl font-bold uppercase tracking-wide">2. General</h3>
            <p className="text-muted-foreground leading-relaxed">
              AI Suite is a private demo/portfolio project that illustrates technical skills. No
              data is evaluated for advertising purposes, no analytics or tracking tools are used,
              and no data is sold.
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h3 className="text-xl font-bold uppercase tracking-wide">3. Hosting (Vercel)</h3>
            <p className="text-muted-foreground leading-relaxed">
              This application is hosted by Vercel Inc. (Vercel Inc., 340 S Lemon Ave #4133, Walnut,
              CA 91789, USA). When you access the site, Vercel automatically processes technical
              access data (including IP address, date and time of access, page requested, browser
              type) in server log files in order to ensure the technical operation of the site. The
              legal basis is Art. 6 (1) (f) GDPR (legitimate interest in secure and functional
              operation). The application&apos;s server-side functions (API routes) run in the EU
              region Dublin; a transfer of data to the USA (third country) can nevertheless occur,
              for example through Vercel&apos;s own processing of log data; according to Vercel, the
              company relies on appropriate safeguards for this purpose (including EU Standard
              Contractual Clauses).
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h3 className="text-xl font-bold uppercase tracking-wide">
              4. Data processed in this application
            </h3>

            <div className="space-y-4 pt-2">
              <div>
                <h4 className="font-semibold text-foreground">a) Rate limiting (IP address)</h4>
                <p className="text-muted-foreground leading-relaxed">
                  To prevent abuse of the AI features and limit costs, each call to the chat,
                  summarization and image-caption endpoints stores a counter: your IP address, the
                  endpoint called and the date. The counter is kept in a Supabase database hosted in
                  the EU (Ireland), is needed only for the current day and is deleted at the latest
                  with the first request on the following day; it is not linked to a user account.
                  No content (your messages, texts or images) is stored there. If the database
                  cannot be reached, the paid features are switched off for the time being. Legal
                  basis: Art. 6 (1) (f) GDPR (legitimate interest in preventing abuse and in
                  predictable operating costs).
                </p>
              </div>

              <div>
                <h4 className="font-semibold text-foreground">b) Theme cookie</h4>
                <p className="text-muted-foreground leading-relaxed">
                  A technically necessary cookie stores your chosen appearance (light/dark). It
                  contains no personal data and serves solely the functionality of the site. Legal
                  basis: § 25 (2) no. 2 TDDDG and Art. 6 (1) (f) GDPR — consent is not required for
                  this.
                </p>
              </div>

              <div>
                <h4 className="font-semibold text-foreground">
                  c) Chat messages, text summaries and image captions
                </h4>
                <p className="text-muted-foreground leading-relaxed">
                  When you use the chatbot, the text summarizer or server-side image captioning, the
                  text you enter or the image you choose is transmitted to one of the following AI
                  providers to generate the reply, summary or caption:
                </p>
                <ul className="list-disc pl-6 text-muted-foreground leading-relaxed space-y-1 mt-2">
                  <li>
                    <span className="text-foreground">OpenAI</span> (OpenAI Ireland Ltd. / OpenAI,
                    L.L.C., USA) — for chat replies and, if you select it, for summaries and image
                    captions
                  </li>
                  <li>
                    <span className="text-foreground">Hugging Face</span> (Hugging Face, Inc., USA)
                    — if you select it, for summaries
                  </li>
                  <li>
                    <span className="text-foreground">Groq</span> (Groq, Inc., USA) — if you select
                    it, for image captions. According to Groq, requests are not stored by default
                    (apart from abuse-monitoring logs kept for up to 30 days) and are not used to
                    train models.
                  </li>
                </ul>
                <p className="text-muted-foreground leading-relaxed mt-2">
                  Images are shrunk in your browser to at most 1024 pixels before upload. This
                  website processes them only in memory to pass them on to the provider and does not
                  store them.
                </p>
                <p className="text-muted-foreground leading-relaxed mt-2">
                  Transmission to these providers may involve processing outside the EU (in
                  particular the USA). Legal basis: Art. 6 (1) (b) GDPR (providing the function you
                  requested). Please do not enter sensitive or identifying data into the chat or the
                  summarizer input, and do not upload images in which people can be recognised.
                </p>
              </div>

              <div>
                <h4 className="font-semibold text-foreground">d) Storage in your browser</h4>
                <p className="text-muted-foreground leading-relaxed">
                  Chat messages, AI-generated session summaries and text summaries you have saved
                  are stored only in your browser&apos;s storage (IndexedDB) on your device. This
                  website&apos;s servers do not store them. For each reply your browser sends the
                  conversation so far, or its summary; the server processes it only to generate the
                  reply and does not keep it. You delete this data by clearing your browser&apos;s
                  site data. Legal basis: Art. 6 (1) (b) GDPR and § 25 (2) no. 2 TDDDG (storage on
                  your device that is strictly necessary for the function you requested).
                </p>
                <p className="text-muted-foreground leading-relaxed mt-2">
                  In the chatbot&apos;s &quot;private mode&quot;, the conversation is not saved even
                  in your browser; it only stays in the page&apos;s memory and is lost when you
                  reload or leave the page. The text is still transmitted to the AI provider to
                  generate the reply (see item c), and IP-based rate limiting (see item a) also
                  applies in private mode.
                </p>
              </div>

              <div>
                <h4 className="font-semibold text-foreground">e) Image previews (Lorem Picsum)</h4>
                <p className="text-muted-foreground leading-relaxed">
                  On the About page, your browser loads preview images directly from the third-party
                  provider Lorem Picsum (picsum.photos). Your IP address may be transmitted to this
                  provider in the process. Legal basis: Art. 6 (1) (f) GDPR (legitimate interest in
                  a functional presentation of the site).
                </p>
              </div>

              <div>
                <h4 className="font-semibold text-foreground">f) Notice and consent dialog</h4>
                <p className="text-muted-foreground leading-relaxed">
                  Before you first use the chatbot, the text summarizer or image captioning, you are
                  informed about the processing (transmission to AI providers, storage in your
                  browser) and asked for your consent. Your decision is stored, together with a
                  version number and timestamp, in your browser&apos;s local storage (localStorage),
                  not on the server. If you decline, you are redirected to the home page and nothing
                  is stored. You can withdraw your consent at any time by clearing your
                  browser&apos;s site data; if this policy changes, your consent will be requested
                  again. Legal basis: Art. 6 (1) (a) GDPR and, for transfers to third countries,
                  Art. 49 (1) (a) GDPR.
                </p>
              </div>

              <div>
                <h4 className="font-semibold text-foreground">
                  g) Image captioning in your browser (local model)
                </h4>
                <p className="text-muted-foreground leading-relaxed">
                  Image captioning also offers a model that runs entirely in your browser; the image
                  does not leave your device. Only when you click &quot;Download model&quot; does
                  your browser download the model files (about 246 MB) from Hugging Face
                  (huggingface.co, Hugging Face, Inc., USA) and the runtime library they need from
                  the content delivery network jsDelivr (cdn.jsdelivr.net). Your IP address and
                  usual connection data are transmitted to these providers in the process. The files
                  are cached in your browser&apos;s storage until you clear the site data. Legal
                  basis: Art. 6 (1) (b) GDPR (providing the function you requested).
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h3 className="text-xl font-bold uppercase tracking-wide">5. Retention period</h3>
            <p className="text-muted-foreground leading-relaxed">
              Rate-limiting data (IP address) is kept only for the current day and deleted at the
              latest with the first request on the following day. Chat messages, session summaries
              and saved text summaries stay only in your browser until you delete them there (by
              clearing site data); of the saved text summaries, the browser keeps at most the 50
              newest.
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h3 className="text-xl font-bold uppercase tracking-wide">6. Your rights</h3>
            <p className="text-muted-foreground leading-relaxed">
              Under the GDPR you have, in particular, the following rights: access (Art. 15),
              rectification (Art. 16), erasure (Art. 17), restriction of processing (Art. 18), data
              portability (Art. 20) and objection (Art. 21) to the processing. Your chats and saved
              summaries are only in your browser and you can delete them there at any time. For
              anything else, such as the rate-limiting data, please contact me by email at{' '}
              <a href="mailto:rushan@engalychev.com" className="underline text-foreground">
                rushan@engalychev.com
              </a>{' '}
              — if possible, state the approximate time of your visit so that I can identify your
              data.
            </p>
            <p className="text-muted-foreground leading-relaxed">
              You also have the right to lodge a complaint with a data protection supervisory
              authority, e.g. the State Commissioner for Data Protection and Freedom of Information
              of Baden-Württemberg.
            </p>
          </section>

          <section className="space-y-2 border-t border-border pt-8">
            <h3 className="text-xl font-bold uppercase tracking-wide">
              7. No automated decision-making
            </h3>
            <p className="text-muted-foreground leading-relaxed">
              No automated decision-making within the meaning of Art. 22 GDPR takes place that would
              have legal or similarly significant effects on you.
            </p>
          </section>

          <p className="text-sm">
            <a href="#main-content" lang="de" className="underline text-foreground">
              Zur deutschen Fassung ↑
            </a>
          </p>
        </div>
      </div>
    </main>
  );
}
