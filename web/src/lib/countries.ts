/** Where you can work from, for remote job search. Codes are ISO 3166; '' means anywhere. */
const CODES =
  'us gb ca au ae ar at be bg br ch cl co cz de dk ee es fi fr gr hk hr hu id ie il in it jp ke kr lt lv mx my ng nl no nz pe ph pk pl pt ro rs se sg sk th tr tw ua vn za'.split(' ')
const names = new Intl.DisplayNames('en', { type: 'region' })
const [us, gb, ca, au, ...rest] = CODES.map((id) => ({ id, name: names.of(id.toUpperCase()) ?? id.toUpperCase() }))
export const COUNTRIES = [us!, gb!, ca!, au!, ...rest.sort((a, b) => a.name.localeCompare(b.name))]
