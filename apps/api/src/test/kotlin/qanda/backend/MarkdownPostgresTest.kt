package qanda.backend

import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.util.UUID
import javax.imageio.ImageIO

class MarkdownPostgresTest : PostgresFixture() {
    @Test fun `standalone documents publish with images preserve source and count visits without answers`() {
        val user=student()
        val course=id(call("POST","/admin/subjects",mapOf("name" to "阅读课${UUID.randomUUID()}")))
        val bank=id(call("POST","/admin/question-banks",mapOf("subjectId" to course,"name" to "复习讲义")))
        val bytes=ByteArrayOutputStream()
        ImageIO.write(BufferedImage(5,4,BufferedImage.TYPE_INT_RGB),"png",bytes)
        val image=id(json.readTree(raw("POST","/admin/question-banks/$bank/images",bytes.toByteArray(),contentType="image/png").body()))
        val source="    code\n\n# Notes\n\n![说明](asset:$image)\n\n"+"内容".repeat(6000)+"\n"
        val document=mapOf("questionBankId" to bank,"type" to "MARKDOWN","stem" to source,"assetIds" to listOf(image))
        for (invalid in listOf(mapOf("correctValue" to false),mapOf("referenceAnswer" to "x"),mapOf("explanation" to "x"),
            mapOf("stem" to "  "),mapOf("stem" to "文".repeat(40001)),mapOf("contentFormat" to "PLAIN_TEXT"),mapOf("assetIds" to emptyList<String>()))) {
            call("POST","/admin/questions",document+invalid,status=422)
        }
        call("POST","/admin/questions",mapOf("questionBankId" to bank,"type" to "READING","stem" to "","passage" to "材料",
            "subQuestions" to listOf(document.minus("questionBankId"))),status=422)
        val doc=id(call("POST","/admin/questions",document))
        val adminBank="/admin/question-banks/$bank"
        val current=call("GET",adminBank)
        call("PUT","$adminBank/publication",mapOf("expectedVersion" to current["version"].asLong(),"status" to "PUBLISHED"))
        val item=call("GET","$adminBank/questions?type=MARKDOWN")["items"].single()
        assertEquals(source,item["stem"].asText())
        assertEquals("MARKDOWN",item["contentFormat"].asText())
        assertTrue(call("GET","/search?keyword=Notes&questionType=MARKDOWN",token=null)["items"].any { it["id"].asText()==doc.toString() })
        val snapshot=mapOf("scope" to mapOf("questionBankId" to bank,"count" to 1),"feedback" to "AFTER_FINISH",
            "expectedContentVersion" to call("GET","/question-banks/$bank",token=null)["contentVersion"].asLong())
        val trial=json.readTree(raw("POST","/practice/trial-snapshots",snapshot,null,extraHeaders=mapOf("X-Qanda-Inline-Images" to "1")).body())
        assertEquals(source,trial["items"].single()["question"]["stem"].asText())
        val session=call("POST","/practice/sessions",snapshot+mapOf("deviceId" to UUID.randomUUID()),user.token)
        val path="/practice/sessions/${id(session)}"
        val read=mapOf("itemId" to session["items"][0]["itemId"],"confirmed" to true,"outcome" to "READ","marked" to true)
        val progress=progressBody(session)+mapOf("items" to listOf(read))
        val ack=progress("$path/sync-commands",progress,user.token)
        call("PUT","/admin/questions/$doc",document+mapOf("expectedVersion" to item["version"],"stem" to "新版"))
        val restored=call("GET",path,token=user.token)["items"].single()
        assertEquals("READ",restored["outcome"].asText())
        assertEquals(item["revisionId"],restored["question"]["revisionId"])
        assertTrue(restored["answer"].isNull && restored["confirmed"].asBoolean())
        val result=finish("$path/finish",progress+mapOf("expectedVersion" to ack["version"]),user.token)
        assertEquals(1,result["answeredCount"].asInt())
        assertTrue(result["objective"]["score"].isNull && result["objective"]["accuracy"].isNull)
        assertEquals(0,result["objective"]["count"].asInt())
        assertEquals(0,result["shortAnswer"]["count"].asInt())
        val stats=call("POST","/me/statistics",mapOf("period" to "ALL"),user.token)
        assertEquals(1,stats["distinctQuestionCount"].asInt())
        assertEquals(0,stats["objectiveAnsweredCount"].asInt())
        assertEquals(1,jdbc.queryForObject("SELECT document_count FROM practice_result WHERE session_id=?",Int::class.java,id(session))!!)
    }

    @Test fun `mixed practice separates visits and unread documents from both grading categories`() {
        val f=fixture()
        val user=student()
        repeat(2) { call("POST","/admin/questions",mapOf("questionBankId" to f.bank,"type" to "MARKDOWN","stem" to "# 文档 $it")) }
        val request=mapOf("scope" to mapOf("questionBankId" to f.bank,"count" to 6,"order" to "SEQUENTIAL"),
            "expectedContentVersion" to call("GET","/question-banks/${f.bank}",token=user.token)["contentVersion"],"deviceId" to UUID.randomUUID())
        val session=call("POST","/practice/sessions",request,user.token)
        val path="/practice/sessions/${id(session)}"
        val docs=session["items"].filter { it["question"]["type"].asText()=="MARKDOWN" }
        val read=mapOf("itemId" to docs.first()["itemId"],"confirmed" to true,"outcome" to "READ")
        val unread=mapOf("itemId" to docs.last()["itemId"],"confirmed" to false,"outcome" to "UNANSWERED")
        val changes=answers(session).take(4)+listOf(read,unread)
        val saved=finish("$path/finish",progressBody(session)+mapOf("items" to changes),user.token)
        assertEquals(5,saved["answeredCount"].asInt())
        assertEquals(3,saved["objective"]["count"].asInt())
        assertEquals(100,saved["objective"]["score"].asInt())
        assertEquals(1,saved["shortAnswer"]["count"].asInt())
        assertEquals("UNANSWERED",saved["items"].last()["outcome"].asText())
        val bad=call("POST","/practice/sessions",request+mapOf("deviceId" to UUID.randomUUID()),user.token)
        val invalid=mapOf("itemId" to bad["items"].last()["itemId"],"answer" to mapOf("text" to "x"),"outcome" to "CORRECT","confirmed" to true)
        progress("/practice/sessions/${id(bad)}/sync-commands",progressBody(bad)+mapOf("items" to listOf(invalid)),user.token,422)
    }
}
