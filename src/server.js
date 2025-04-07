const express = require("express")
const server = express()
const bcrypt = require("bcrypt")
const session = require("express-session")

// ✅ AQUI — mover esse bloco logo após criar o `server`
server.use(session({
    secret: "blackrun_seguro",
    resave: false,
    saveUninitialized: false
}))

// continuar o resto normalmente:
server.listen(3000)

const db = require("./database/db")

// middleware de proteção
function checkAuth(req, res, next) {
    if (req.session.userId) {
        return next()
    }
    res.redirect("/login")
}


// configurar pasta public
server.use(express.static("public"))

//habilitar o uso do req.body na nossa aplicação
server.use(express.urlencoded({ extended: true }))


// utilizando template engine
const nunjucks = require("nunjucks")
nunjucks.configure("src/views", {
    express: server,
    noCache: true // guardando coisas na memoria p te responder mais rapido
})


// configurar caminhos da minha aplicação 
//página inicial

server.get("/", (req, res) => {
    const userName = req.session.userName || null
    return res.render("index.html", {
        title: "Blackrun",
        userName: userName
    })
})




// configurando todas as rotas

server.get("/login", (req, res) => {
    return res.render("login.html")
})


// Cadastro de usuário
server.post("/saveuser", async (req, res) => {
    const { name, email, password } = req.body

    try {
        // Criptografar a senha
        const hashedPassword = await bcrypt.hash(password, 10)

        const query = `
            INSERT INTO users (
                name,
                email,
                password
            ) VALUES (?, ?, ?);
        `

        const values = [name, email, hashedPassword]

        db.query(query, values, function(err) {
            if (err) {
                console.log(err)
                return res.send("Erro ao cadastrar o usuário")
            }

            console.log("Usuário cadastrado com sucesso!")
            return res.render("login.html", { userSaved: true })
        })

    } catch (error) {
        console.log(error)
        return res.send("Erro interno ao cadastrar")
    }
})



// Login de usuário
server.post("/login", (req, res) => {
    const { email, password } = req.body

    const query = `SELECT * FROM users WHERE email = ?`

    db.query(query, [email], async function(err, rows) {
        if (err || rows.length === 0) {
            console.log("Usuário não encontrado:", err)
            return res.render("login.html", { loginFailed: true })
        }

        const user = rows[0]

        const match = await bcrypt.compare(password, user.password)

        if (!match) {
            return res.render("login.html", { loginFailed: true })
        }

        // ✅ Salvar ID e nome do usuário na sessão
        req.session.userId = user.id
        req.session.userName = user.name // <-- importante pra exibir no header

        // ✅ Redirecionar para a página de criação de corrida
        return res.redirect("/create-point")
    })
})







//cria corridas sem estar logado
// server.get("/create-point", (req, res) => { 
   
//    //req.query: query strings da nossa url 
  
//    //console.log(req.query)
   
//    return res.render("create-point.html")
// })

//precisa estar logado para criar corridas
server.get("/create-point", checkAuth, (req, res) => {
    const userId = req.session.userId

    const query = `SELECT * FROM users WHERE id = ?`
    db.query(query, [userId], function(err, rows) {
        if (err || rows.length === 0) {
            console.log("Erro ao buscar usuário:", err)
            return res.redirect("/login")
        }

        const user = rows[0]
        return res.render("create-point.html", { userName: user.name })
    })
})


 

server.post("/savepoint", (req, res) => {

    // req.body = o corpo do formulário
    //console.log(req.body)

    //inserir dados no banco de dados
      const query = `
     INSERT INTO places (
         image,
          name,
          address,
          address2,
          state,
          city,
          items
      ) VALUES (?,?,?,?,?,?,?);
  `

  const values = [
     req.body.image,
     req.body.name,
     req.body.address,
     req.body.address2,
     req.body.state,
     req.body.city,
     req.body.items
     
  ]

  function afterInsertData(err) {
      if(err) {
          console.log(err)
          return res.send("Erro no cadastro")
      }

      console.log("Cadastrado com sucesso")
      console.log(this)

      return res.render("create-point.html", { saved: true })

  }

//   db.run(query, values, afterInsertData)
db.query(query, values, function(err, results) {
    if (err) {
        console.log(err)
        return res.send("Erro no cadastro")
    }

    console.log("Cadastrado com sucesso")
    return res.render("create-point.html", { saved: true })
})

  
})



server.get("/search", (req, res) => { 

    const search = req.query.search

    if(search == "" ) {
        // pesquisa vazia
         return res.render("search-results.html", { total: 0})

    }




    // pegar os dados do banco de dados
    // sul
    //chapadão do sul
    // rio do sul
    // sulamericana - ideias da porcentagem
        // db.all(`SELECT * FROM places WHERE city LIKE '%${search}%'`, function(err, rows) {
            const query = `SELECT * FROM places WHERE city LIKE ?`
            db.query(query, [`%${search}%`], function(err, rows) {
            
            if(err) {
                return console.log(err)
            }
            
           const total = rows.length

            // mostrar a pag html com os dados do banco de dados
            return res.render("search-results.html", { places: rows, total: total})
        }) 


})

server.get("/logout", (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.send("Erro ao fazer logout")
        }

        res.redirect("/")
    })
})


server.get("/eventos", (req, res) => {
    const query = `SELECT * FROM places`

    db.query(query, function(err, rows) {
        if (err) {
            return console.log(err)
        }

        const total = rows.length
        return res.render("search-results.html", { places: rows, total: total })
    })
})
